type SubjectOption = { id: string; name: string };

type Props = {
  subjects: SubjectOption[];
  value: string;
  onChange: (subjectId: string) => void;
  disabled?: boolean;
};

export function AssistantSubjectSelector({ subjects, value, onChange, disabled = false }: Props) {
  return <label className="assistant-subject-context">
    <span><strong>Môn học hiện tại</strong><small>Chỉ hỏi trong phạm vi môn đã chọn</small></span>
    <select aria-label="Môn học hiện tại" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} required>
      <option value="">Chọn môn học</option>
      {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
    </select>
  </label>;
}
