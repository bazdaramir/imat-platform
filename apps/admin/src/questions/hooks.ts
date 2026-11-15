import { useQuery } from '@tanstack/react-query';
import type { SourceExamDto, SubjectDto } from '@imat/shared';
import { api } from '@imat/ui';

export const mediaUrl = (id: string) => `/api/v1/media/${id}`;

export function useSubjects() {
  return useQuery({ queryKey: ['subjects'], queryFn: () => api<SubjectDto[]>('/admin/subjects') });
}

export function useSources() {
  return useQuery({
    queryKey: ['source-exams'],
    queryFn: () => api<SourceExamDto[]>('/admin/source-exams'),
  });
}

export function useQuestionTags() {
  return useQuery({
    queryKey: ['question-tags'],
    queryFn: () => api<{ tag: string; count: number }[]>('/admin/questions/tags'),
  });
}

export const sourceLabel = (s: { name: string; year: number | null }) =>
  s.year ? `${s.name} ${s.year}` : s.name;
