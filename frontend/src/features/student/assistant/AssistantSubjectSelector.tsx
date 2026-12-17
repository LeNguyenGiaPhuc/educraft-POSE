type SubjectOption = { id: string; name: string; classroomName?: string };

type Props = {
  subjects: SubjectOption[];
  value: string;
  onChange: (subjectId: string) => void;
  disabled?: boolean;
};

export function AssistantSubjectSelector({ subjects, value, onChange, disabled = false }: Props) {
  return <label className="assistant-subject-context">
    <strong>Môn học</strong>
    <select aria-label="Môn học hiện tại" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} required>
      <option value="">Chọn môn học</option>
      {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}{subject.classroomName ? ` · ${subject.classroomName}` : ''}</option>)}
    </select>
  </label>;
}
