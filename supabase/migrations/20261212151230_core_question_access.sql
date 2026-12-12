insert into iwb_private.question_access(kind, problem_id, tier) values
  ('coding', '0373-single-trade-profit', 'free'),
  ('coding', '0374-products-without-current', 'free'),
  ('coding', '0375-spiral-order', 'free'),
  ('coding', '0376-longest-palindrome', 'free'),
  ('coding', '0377-count-set-bits', 'free'),
  ('coding', '0378-trapped-rainwater', 'free'),
  ('coding', '0379-move-zeros', 'free'),
  ('coding', '0380-search-sorted-matrix', 'free')
on conflict (kind, problem_id) do nothing;
