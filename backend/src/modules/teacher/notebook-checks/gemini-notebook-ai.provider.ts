import { AppError } from '../../../shared/errors/app-error.js';
import {
  isRetryableAiProviderError,
  normalizeAiMaxRetries,
  waitForAiRetry,
} from '../../../shared/ai-provider-retry.js';
import type {
  AiAnalysisResult,
  AiCriterionSuggestion,
  AnalyzeNotebookParams,
  NotebookAiAnalysisProvider,
  NotebookImageInput,
} from './notebook-ai-analysis.provider.js';
import { NOTEBOOK_EVALUATION_SYSTEM_PROMPT } from './notebook-evaluation-system-prompt.js';
import { NOTEBOOK_OCR_SYSTEM_PROMPT } from './notebook-ocr-system-prompt.js';

type GeminiProviderOptions = {
  apiKey?: string;
  model: string;
  timeoutMs: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  maxReferenceImages: number;
  maxSubmissionImages: number;
  maxTotalBytes: number;
  fetchImpl?: typeof fetch;
};

type JsonSchema = Record<string, unknown>;

const ocrSchema: JsonSchema = {
  type: 'OBJECT',
  properties: {
    reference_text: { type: 'STRING' },
    submission_text: { type: 'STRING' },
  },
  required: ['reference_text', 'submission_text'],
};

const evaluationSchema: JsonSchema = {
  type: 'OBJECT',
  properties: {
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          criterion_id: { type: 'STRING' },
          status: {
            type: 'STRING',
            enum: ['RECORDED', 'NEEDS_SUPPLEMENTATION', 'UNDETERMINED'],
          },
          note: { type: 'STRING' },
          evidence: { type: 'STRING' },
          confidence: { type: 'NUMBER', minimum: 0, maximum: 1 },
        },
        required: ['criterion_id', 'status', 'note', 'evidence', 'confidence'],
      },
    },
  },
  required: ['suggestions'],
};

function unavailable(message: string): AiAnalysisResult {
  return { status: 'UNAVAILABLE', message };
}

function failed(message: string): AiAnalysisResult {
  return { status: 'FAILED', message };
}

function imagePart(image: NotebookImageInput) {
  return {
    inline_data: {
      mime_type: image.mimeType,
      data: image.buffer.toString('base64'),
    },
  };
}

function textFromResponse(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const candidates = (value as { candidates?: unknown[] }).candidates;
  if (!Array.isArray(candidates)) return '';

  return candidates
    .flatMap((candidate) => {
      if (!candidate || typeof candidate !== 'object') return [];
      const content = (candidate as { content?: unknown }).content;
      if (!content || typeof content !== 'object') return [];
      const parts = (content as { parts?: unknown[] }).parts;
      if (!Array.isArray(parts)) return [];
      return parts.flatMap((part) => {
        if (!part || typeof part !== 'object') return [];
        const text = (part as { text?: unknown }).text;
        return typeof text === 'string' ? [text] : [];
      });
    })
    .join('')
    .trim();
}

function parseJson(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Not an object');
    return value as Record<string, unknown>;
  } catch {
    throw new AppError('Gemini trả về dữ liệu không hợp lệ.', 502, 'AI_PROVIDER_INVALID_RESPONSE');
  }
}

function safeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function safeStatus(value: unknown): AiCriterionSuggestion['status'] {
  if (value === 'RECORDED' || value === 'NEEDS_SUPPLEMENTATION') return value;
  return 'UNDETERMINED';
}

function mapSuggestions(value: unknown, validCriterionIds: Set<string>): AiCriterionSuggestion[] {
  if (!Array.isArray(value)) {
    throw new AppError('Gemini không trả về danh sách tiêu chí.', 502, 'AI_PROVIDER_INVALID_RESPONSE');
  }

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Record<string, unknown>;
    const criterionId = safeText(raw.criterion_id ?? raw.criterionId);
    if (!validCriterionIds.has(criterionId)) return [];
    const confidence = Number(raw.confidence);
    return [{
      criterionId,
      status: safeStatus(raw.status),
      note: safeText(raw.note),
      evidence: safeText(raw.evidence),
      confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
    }];
  });
}

function buildOcrTaskPrompt(referenceCount: number, submissionCount: number): string {
  return [
    `Có ${referenceCount} ảnh vở mẫu đứng trước, sau đó là ${submissionCount} ảnh bài nộp của học sinh. Hãy giữ đúng thứ tự nhóm ảnh này khi đọc.`,
    'Nếu chữ mờ hoặc không đọc chắc chắn, ghi ngắn phần không chắc chắn thay vì đoán.',
    'Trả về reference_text và submission_text theo response schema.',
  ].join('\n');
}

function buildEvaluationTaskPrompt(
  criteria: AnalyzeNotebookParams['criteria'],
  referenceText: string,
  submissionText: string
): string {
  const criterionText = criteria
    .map((criterion) => `${criterion.id}: ${criterion.content}`)
    .join('\n');

  return [
    'TIÊU CHÍ:',
    criterionText,
    '',
    'BÀI MẪU:',
    referenceText,
    '',
    'BÀI NỘP:',
    submissionText,
  ].join('\n');
}

export function createGeminiNotebookAiProvider(options: GeminiProviderOptions): NotebookAiAnalysisProvider {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxRetries = normalizeAiMaxRetries(options.maxRetries);

  async function generate<T>(
    systemPrompt: string,
    taskPrompt: string,
    images: NotebookImageInput[],
    schema: JsonSchema,
    mapResponse: (response: Record<string, unknown>) => T
  ): Promise<T> {
    if (!options.apiKey || typeof fetchImpl !== 'function') {
      throw new AppError('Gemini chưa được cấu hình.', 503, 'AI_PROVIDER_UNAVAILABLE');
    }

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
      try {
        const response = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent?key=${encodeURIComponent(options.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: systemPrompt }],
              },
              contents: [{
                role: 'user',
                parts: [{ text: taskPrompt }, ...images.map(imagePart)],
              }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json',
                responseSchema: schema,
              },
            }),
          }
        );

        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          throw new AppError(
            'Gemini không thể xử lý yêu cầu hiện tại.',
            502,
            retryable ? 'AI_PROVIDER_RETRYABLE' : 'AI_PROVIDER_FAILED'
          );
        }

        const body: unknown = await response.json();
        const text = textFromResponse(body);
        if (!text) throw new AppError('Gemini trả về phản hồi rỗng.', 502, 'AI_PROVIDER_INVALID_RESPONSE');
        return mapResponse(parseJson(text));
      } catch (error) {
        if (error instanceof AppError) {
          if (isRetryableAiProviderError(error) && attempt < maxRetries) {
            await waitForAiRetry(attempt, options.retryBaseDelayMs);
            continue;
          }
          if (error.code === 'AI_PROVIDER_RETRYABLE') {
            throw new AppError('Gemini không thể xử lý yêu cầu hiện tại.', 502, 'AI_PROVIDER_FAILED');
          }
          throw error;
        }
        if (error instanceof Error && error.name === 'AbortError') {
          if (attempt < maxRetries) {
            await waitForAiRetry(attempt, options.retryBaseDelayMs);
            continue;
          }
          throw new AppError('Gemini xử lý quá thời gian cho phép.', 502, 'AI_PROVIDER_TIMEOUT');
        }
        if (attempt < maxRetries) {
          await waitForAiRetry(attempt, options.retryBaseDelayMs);
          continue;
        }
        throw new AppError('Không thể kết nối tới Gemini.', 502, 'AI_PROVIDER_FAILED');
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new AppError('Không thể kết nối tới Gemini.', 502, 'AI_PROVIDER_FAILED');
  }

  return {
    async analyzeSubmission(params): Promise<AiAnalysisResult> {
      if (!options.apiKey) return unavailable('Gemini chưa được cấu hình; giáo viên có thể đánh giá thủ công.');
      if (params.referenceFiles.length === 0) return failed('Hoạt động chưa có ảnh vở mẫu.');
      if (params.submissionFiles.length === 0) return failed('Bài nộp chưa có ảnh để phân tích.');
      if (params.referenceFiles.length > options.maxReferenceImages) {
        return failed(`Số ảnh vở mẫu vượt quá giới hạn ${options.maxReferenceImages} ảnh.`);
      }
      if (params.submissionFiles.length > options.maxSubmissionImages) {
        return failed(`Số ảnh bài nộp vượt quá giới hạn ${options.maxSubmissionImages} ảnh.`);
      }

      const totalBytes = [...params.referenceFiles, ...params.submissionFiles]
        .reduce((total, image) => total + image.buffer.byteLength, 0);
      if (totalBytes > options.maxTotalBytes) {
        return failed('Tổng dung lượng ảnh vượt quá giới hạn cho phép.');
      }

      try {
        const { referenceText, submissionText } = await generate(
          NOTEBOOK_OCR_SYSTEM_PROMPT,
          buildOcrTaskPrompt(params.referenceFiles.length, params.submissionFiles.length),
          [...params.referenceFiles, ...params.submissionFiles],
          ocrSchema,
          (ocr) => {
            const referenceText = safeText(ocr.reference_text);
            const submissionText = safeText(ocr.submission_text);
            if (!referenceText || !submissionText) {
              throw new AppError(
                'Gemini không đọc được đủ nội dung ảnh để đối chiếu.',
                502,
                'AI_PROVIDER_INVALID_RESPONSE'
              );
            }
            return { referenceText, submissionText };
          }
        );

        const suggestions = await generate(
          NOTEBOOK_EVALUATION_SYSTEM_PROMPT,
          buildEvaluationTaskPrompt(params.criteria, referenceText, submissionText),
          [],
          evaluationSchema,
          (evaluation) => mapSuggestions(
            evaluation.suggestions,
            new Set(params.criteria.map((criterion) => criterion.id))
          )
        );

        return {
          status: 'READY',
          ocrText: `Bài mẫu:\n${referenceText}\n\nBài nộp:\n${submissionText}`,
          suggestions,
        };
      } catch (error) {
        if (error instanceof AppError && error.code === 'AI_PROVIDER_UNAVAILABLE') {
          return unavailable(error.message);
        }
        return failed(error instanceof AppError ? error.message : 'Gemini không thể hoàn tất phân tích.');
      }
    },
  };
}
