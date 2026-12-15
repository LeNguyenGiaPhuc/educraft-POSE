import { describe, expect, it } from 'vitest';
import { foundationSubjects, foundationUsers, subjectsForGrade } from '../../../../backend/src/dev/school-foundation.data.js';
import { validateContact, validateFullName, validateUsername } from '../../../../backend/src/shared/account-identity.js';

describe('school foundation dataset', () => {
  it('contains only the approved 18 subjects and assigns 74 class subjects', () => {
    expect(foundationSubjects).toHaveLength(18);
    expect(new Set(foundationSubjects.map(item => item.key)).size).toBe(18);
    let assignments = 0;
    for (let grade = 6; grade <= 12; grade++) {
      const keys = subjectsForGrade(grade);
      expect(keys).toHaveLength(grade < 10 ? 11 : 10);
      for (const key of keys) expect(foundationSubjects.some(item => item.key === key)).toBe(true);
      assignments += keys.length;
    }
    expect(assignments).toBe(74);
    expect(subjectsForGrade(6)).toContain('khtn');
    expect(subjectsForGrade(6)).not.toContain('vatli');
    expect(subjectsForGrade(12)).not.toContain('khtn');
    expect(() => subjectsForGrade(5)).toThrow();
  });

  it('provides 18 specialized teachers and 140 valid synthetic student identities', () => {
    const teachers = foundationUsers.filter(item => item.role === 'TEACHER');
    const students = foundationUsers.filter(item => item.role === 'STUDENT');
    expect(teachers).toHaveLength(18);
    expect(students).toHaveLength(140);
    expect(new Set(foundationUsers.map(item => item.username)).size).toBe(158);
    expect(new Set(foundationUsers.map(item => item.fullName)).size).toBe(158);
    for (const item of foundationUsers) {
      expect(validateUsername(item.username)).toBeNull();
      expect(validateFullName(item.fullName)).toBeNull();
      expect(validateContact(item.contact)).toBeNull();
      expect(item.contact.endsWith('@educraft.example')).toBe(true);
    }
    for (let grade = 6; grade <= 12; grade++) expect(students.filter(item => item.grade === grade)).toHaveLength(20);
    expect(new Set(teachers.map(item => item.subjectKey)).size).toBe(18);
  });
});
