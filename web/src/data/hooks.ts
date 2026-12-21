import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type QuestionFilters } from "./api";
import type { ID, Role } from "./types";

export const qk = {
  me: ["me"] as const,
  dashboard: ["dashboard"] as const,
  classes: ["classes"] as const,
  classDetail: (id: ID) => ["class", id] as const,
  student: (id: ID) => ["student", id] as const,
  submission: (id: ID) => ["submission", id] as const,
  review: ["review"] as const,
  topics: ["topics"] as const,
  questions: (f: QuestionFilters) => ["questions", f] as const,
  jobs: ["jobs"] as const,
  job: (id: ID) => ["job", id] as const,
  notifications: (r: Role) => ["notifications", r] as const,
  studentHome: ["studentHome"] as const,
  studentTasks: ["studentTasks"] as const,
  omrTests: ["omrTests"] as const,
  omrTest: (id: ID) => ["omrTest", id] as const,
};

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: api.getMe });
export const useDashboard = () => useQuery({ queryKey: qk.dashboard, queryFn: api.getTeacherDashboard });
export const useClasses = () => useQuery({ queryKey: qk.classes, queryFn: api.getClasses });
export const useClassDetail = (id: ID) => useQuery({ queryKey: qk.classDetail(id), queryFn: () => api.getClassDetail(id) });
export const useStudentProfile = (id: ID) => useQuery({ queryKey: qk.student(id), queryFn: () => api.getStudentProfile(id) });
export const useReviewQueue = () => useQuery({ queryKey: qk.review, queryFn: api.getReviewQueue });
export const useTopics = () => useQuery({ queryKey: qk.topics, queryFn: () => api.getTopics(), staleTime: Infinity });
export const useQuestions = (f: QuestionFilters) => useQuery({ queryKey: qk.questions(f), queryFn: () => api.getQuestions(f), placeholderData: (p) => p });
export const useNotifications = (role: Role) => useQuery({ queryKey: qk.notifications(role), queryFn: () => api.getNotifications(role), refetchInterval: 15_000 });
export const useStudentHome = () => useQuery({ queryKey: qk.studentHome, queryFn: api.getStudentHome });
export const useStudentTasks = () => useQuery({ queryKey: qk.studentTasks, queryFn: api.getStudentTasks });

export function useMarkAllRead(role: Role) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.markAllNotificationsRead(role),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.notifications(role) }),
  });
}

/** Mavzu nomini topish (mavzular roʻyxati keshdan) */
export function useTopicName() {
  const { data } = useTopics();
  return (id: string | null | undefined) => data?.find((tp) => tp.id === id)?.name ?? "";
}

export const useOmrTests = () => useQuery({ queryKey: qk.omrTests, queryFn: api.getOmrTests });
export const useOmrTest = (id: ID | undefined) => useQuery({ queryKey: qk.omrTest(id ?? ""), queryFn: () => api.getOmrTest(id!), enabled: !!id });
