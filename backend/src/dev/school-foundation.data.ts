// Synthetic presentation identities, not records of real staff or students.
export const foundationSubjects = [
  { key: 'toan', name: 'Toán', teacher: 'Nguyễn Hoàng Minh' },
  { key: 'nguvan', name: 'Ngữ văn', teacher: 'Trần Ngọc Hạnh' },
  { key: 'tienganh', name: 'Tiếng Anh', teacher: 'Lê Thanh Trúc' },
  { key: 'gdcd', name: 'Giáo dục công dân', teacher: 'Phạm Minh Tâm' },
  { key: 'khtn', name: 'Khoa học tự nhiên', teacher: 'Hoàng Đức Huy' },
  { key: 'lichsudiali', name: 'Lịch sử và Địa lí', teacher: 'Vũ Thùy Dương' },
  { key: 'congnghe', name: 'Công nghệ', teacher: 'Đặng Quang Khải' },
  { key: 'tinhoc', name: 'Tin học', teacher: 'Bùi Tuấn Kiệt' },
  { key: 'gdtc', name: 'Giáo dục thể chất', teacher: 'Đỗ Hải Nam' },
  { key: 'amnhac', name: 'Âm nhạc', teacher: 'Hồ Bảo Ngọc' },
  { key: 'mithuat', name: 'Mĩ thuật', teacher: 'Ngô Phương Thảo' },
  { key: 'lichsu', name: 'Lịch sử', teacher: 'Dương Anh Tuấn' },
  { key: 'diali', name: 'Địa lí', teacher: 'Lý Thu Hà' },
  { key: 'vatli', name: 'Vật lí', teacher: 'Đinh Quốc Bảo' },
  { key: 'hoahoc', name: 'Hóa học', teacher: 'Mai Khánh Linh' },
  { key: 'sinhhoc', name: 'Sinh học', teacher: 'Trịnh Gia Hân' },
  { key: 'gdktpl', name: 'Giáo dục kinh tế và pháp luật', teacher: 'Phan Nhật Quang' },
  { key: 'gdqpan', name: 'Giáo dục quốc phòng và an ninh', teacher: 'Võ Trung Hiếu' },
];

export function subjectsForGrade(grade: number): string[] {
  if (!Number.isInteger(grade) || grade < 6 || grade > 12) throw new Error('Only grades 6–12 are supported');
  if (grade < 10) return ['toan', 'nguvan', 'tienganh', 'gdcd', 'khtn', 'lichsudiali', 'congnghe', 'tinhoc', 'gdtc', 'amnhac', 'mithuat'];
  const common = ['toan', 'nguvan', 'tienganh', 'lichsu', 'gdtc', 'gdqpan'];
  return [...common, ...(grade === 12 ? ['diali', 'gdktpl', 'congnghe', 'tinhoc'] : ['vatli', 'hoahoc', 'sinhhoc', 'tinhoc'])];
}

export type FoundationUser = {
  username: string; fullName: string; contact: string;
  role: 'TEACHER' | 'STUDENT'; subjectKey?: string; grade?: number;
};

export const foundationUsers: FoundationUser[] = foundationSubjects.map(subject => ({
  username: `mau.gv.${subject.key}`, fullName: subject.teacher,
  contact: `gv.${subject.key}@educraft.example`, role: 'TEACHER', subjectKey: subject.key,
}));

const surnames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng'];
const givenNames = ['Minh Anh', 'Gia Bảo', 'Ngọc Châu', 'Đức Duy', 'Thùy Dung', 'Bảo Hân', 'Quang Huy', 'Khánh An', 'Tuấn Khang', 'Hải Đăng', 'Mai Chi', 'Nhật Linh', 'Phương Nhi', 'Quốc Phong', 'Thanh Vy', 'Minh Quân', 'Thảo Nguyên', 'Anh Thư', 'Thiên Ân', 'Trúc Lam'];
for (let grade = 6; grade <= 12; grade++) {
  for (let index = 0; index < givenNames.length; index++) {
    const code = `${String(grade).padStart(2, '0')}.${String(index + 1).padStart(3, '0')}`;
    foundationUsers.push({
      username: `mau.hs${code}`, fullName: `${surnames[grade - 6]} ${givenNames[index]}`,
      contact: `hs${code}@educraft.example`, role: 'STUDENT', grade,
    });
  }
}
