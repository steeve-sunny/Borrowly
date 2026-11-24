-- Test data for Borrowly

-- demo users
INSERT INTO users (id, name, email) VALUES
(1, 'Alex Owner', 'alex@example.test'),
(2, 'Sam Borrower', 'sam@example.test'),
(3, 'Taylor Student', 'taylor@example.test')
ON CONFLICT DO NOTHING;

-- demo items
INSERT INTO items (id, owner_id, name, description, category, condition, location, is_available) VALUES
(1, 1, 'Cordless drill', 'Good for shelves and small repairs', 'Tools', 'Good', 'Rathmines', false),
(2, 2, 'Tent', 'Two person tent', 'Outdoors', 'Like new', 'Portobello', true),
(3, 3, 'Stand mixer', 'Comes with whisk and dough hook', 'Kitchen', 'Good', 'Harolds Cross', false),
(4, 1, 'Graphing calculator', 'TI-84', 'Electronics', 'Working', 'Glasnevin', true),
(5, 3, 'Bike pump', NULL, 'Sports', 'Good', 'Drumcondra', false),
(6, 2, 'Board games', 'Catan and Ticket to Ride', 'Games', 'Good', 'Portobello', true)
ON CONFLICT DO NOTHING;


--demo borrow requests
INSERT INTO borrow_requests (id, item_id, borrower_id, status) VALUES
(1, 1, 2, 'approved'),
(2, 3, 2, 'approved'),
(3, 2, 3, 'approved'),
(4, 5, 1, 'approved'),
(5, 6, 1, 'pending'),
(6, 4, 3, 'rejected')
ON CONFLICT DO NOTHING;

INSERT INTO loans (id, request_id, item_id, borrower_id, started_at, due_date, return_requested_at, returned_at) VALUES
-- Sam still has Alex's drill
(1, 1, 1, 2, NOW() - INTERVAL '4 days', CURRENT_DATE + 3, NULL, NULL),
-- Sam says he returned Taylor's mixer, Taylor hasn't confirmed yet
(2, 2, 3, 2, NOW() - INTERVAL '5 days', CURRENT_DATE + 2, NOW() - INTERVAL '1 day', NULL),
-- Taylor returned Sam's tent and Sam confirmed
(3, 3, 2, 3, NOW() - INTERVAL '19 days', CURRENT_DATE - 10, NOW() - INTERVAL '12 days', NOW() - INTERVAL '11 days'),
-- Alex is late returning Taylor's bike pump
(4, 4, 5, 1, NOW() - INTERVAL '14 days', CURRENT_DATE - 4, NULL, NULL)
ON CONFLICT DO NOTHING;

-- updates the counter to avoid crash
SELECT setval('users_id_seq', (SELECT MAX(id) FROM users));
SELECT setval('items_id_seq', (SELECT MAX(id) FROM items));
SELECT setval('borrow_requests_id_seq', (SELECT MAX(id) FROM borrow_requests));
SELECT setval('loans_id_seq', (SELECT MAX(id) FROM loans));