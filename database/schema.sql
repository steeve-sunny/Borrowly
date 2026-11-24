-- Database for Borrowly 
-- Second version, added return_requested at

DROP TABLE IF EXISTS loans;
DROP TABLE IF EXISTS borrow_requests;
DROP TABLE IF EXISTS items;
DROP TABLE IF EXISTS users;

-- Students using the app
CREATE TABLE users (
    id         SERIAL PRIMARY KEY,
    name       VARCHAR(60)  NOT NULL,
    email      VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- Things people can lend out
CREATE TABLE items (
    id           SERIAL PRIMARY KEY,
    owner_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         VARCHAR(80)  NOT NULL,
    description  VARCHAR(140),
    category     VARCHAR(40)  NOT NULL,
    condition    VARCHAR(10)
                 CHECK (condition IN ('Like new', 'Good', 'Working')),
    location     VARCHAR(45),
    is_available BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- When someone asks to borrow an item
CREATE TABLE borrow_requests (
    id          SERIAL PRIMARY KEY,
    item_id     INTEGER     NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    borrower_id INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status      VARCHAR(10) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at  TIMESTAMP   NOT NULL DEFAULT NOW()
);

-- When a request is approved the item is on loan returned_at stays empty until the item comes back
CREATE TABLE loans (
    id          SERIAL PRIMARY KEY,
    request_id  INTEGER   NOT NULL UNIQUE REFERENCES borrow_requests(id) ON DELETE CASCADE,
    item_id     INTEGER   NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    borrower_id INTEGER   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at  TIMESTAMP NOT NULL DEFAULT NOW(),
    -- the date the item should be back by 
    due_date    DATE      NOT NULL,
    return_requested_at TIMESTAMP,
    returned_at TIMESTAMP,
    CHECK (return_requested_at IS NULL OR return_requested_at >= started_at),
    -- return_requested_at: borrower reports that they returned it
    -- returned at: owner confirms they received it
    CHECK (returned_at IS NULL OR (return_requested_at IS NOT NULL AND returned_at >= return_requested_at))
);

-- The same item can't be lent to two people at once
CREATE UNIQUE INDEX one_active_loan_per_item
    ON loans (item_id) WHERE returned_at IS NULL;

-- Makes searching by name and category faster
CREATE INDEX items_name_idx     ON items (LOWER(name));
CREATE INDEX items_category_idx ON items (category);

-- Local demo identities used by the app's user selector.
INSERT INTO users (id, name, email) VALUES
    (1, 'Alex Owner', 'alex@example.test'),
    (2, 'Sam Borrower', 'sam@example.test'),
    (3, 'Taylor Student', 'taylor@example.test')
ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT MAX(id) FROM users), 1));
