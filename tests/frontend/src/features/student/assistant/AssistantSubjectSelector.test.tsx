import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AssistantSubjectSelector } from '../../../../../../frontend/src/features/student/assistant/AssistantSubjectSelector.js';

describe('AssistantSubjectSelector', () => {
  it('requires an explicit current subject and preserves the selected value', () => {
    const html = renderToStaticMarkup(<AssistantSubjectSelector
      subjects={[
        { id: 'history-11a2', name: 'Lịch sử' },
        { id: 'math-11a2', name: 'Toán' },
      ]}
      value="history-11a2"
      onChange={vi.fn()}
    />);

    expect(html).toContain('Môn học hiện tại');
    expect(html).toContain('Chọn môn học');
    expect(html).toContain('value="history-11a2" selected=""');
    expect(html).toContain('<strong>Môn học</strong>');
    expect(html).not.toContain('Chỉ hỏi trong phạm vi môn đã chọn');
  });
});
