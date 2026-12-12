-- Assign only new questions. Existing choices stay in effect across revisions.
insert into iwb_private.question_access(kind, problem_id, tier) values
  ('coding', '0371-reverse-linked-list', 'free'),
  ('coding', '0372-count-jump-paths', 'free'),
  ('design', 'design-distributed-cache', 'free'),
  ('design', 'design-trending-videos', 'free'),
  ('design', 'design-price-tracker', 'free')
on conflict (kind, problem_id) do nothing;
