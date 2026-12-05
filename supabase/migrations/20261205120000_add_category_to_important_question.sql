alter table public."important_Queation"
  add column if not exists category public.question_marks_enum;
