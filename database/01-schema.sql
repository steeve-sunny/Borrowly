-- Database for Borrowly 
-- Second version, added return_requested at

-- Students using the app
CREATE TABLE IF NOT EXISTS users (
    id         SERIAL PRIMARY KEY,
    name       VARCHAR(60)  NOT NULL,
    email      VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- Things people can lend out
CREATE TABLE IF NOT EXISTS items (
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
CREATE TABLE IF NOT EXISTS borrow_requests (
    id          SERIAL PRIMARY KEY,
    item_id     INTEGER     NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    borrower_id INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status      VARCHAR(10) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at  TIMESTAMP   NOT NULL DEFAULT NOW()
);

-- When a request is approved the item is on loan returned_at stays empty until the item comes back
CREATE TABLE IF NOT EXISTS loans (
    id          SERIAL PRIMARY KEY,
    request_id  INTEGER   NOT NULL UNIQUE REFERENCES borrow_requests(id) ON DELETE CASCADE,
    item_id     INTEGER   NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    borrower_id INTEGER   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at  TIMESTAMP NOT NULL DEFAULT NOW(),
    -- the date the item should be back by 
    due_date    DATE      NOT NULL,
    return_requested_at TIMESTAMP,
    returned_at TIMESTAMP,
    CONSTRAINT loans_request_after_start
        CHECK (return_requested_at IS NULL OR return_requested_at >= started_at),
    -- return_requested_at: borrower reports that they returned it
    -- returned at: owner confirms they received it
    CONSTRAINT loans_confirm_after_request
        CHECK (returned_at IS NULL OR (return_requested_at IS NOT NULL AND returned_at >= return_requested_at))
);

-- The same item can't be lent to two people at once
CREATE UNIQUE INDEX IF NOT EXISTS one_active_loan_per_item
    ON loans (item_id) WHERE returned_at IS NULL;

-- Makes searching by name and category faster
CREATE INDEX IF NOT EXISTS items_name_idx     ON items (LOWER(name));
CREATE INDEX IF NOT EXISTS items_category_idx ON items (category);

-- v2: two-step return
ALTER TABLE loans ADD COLUMN IF NOT EXISTS return_requested_at TIMESTAMP;

UPDATE loans
SET return_requested_at = returned_at
WHERE returned_at IS NOT NULL AND return_requested_at IS NULL;

ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_request_after_start;
ALTER TABLE loans ADD CONSTRAINT loans_request_after_start
    CHECK (return_requested_at IS NULL OR return_requested_at >= started_at);

ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_confirm_after_request;
ALTER TABLE loans ADD CONSTRAINT loans_confirm_after_request
    CHECK (returned_at IS NULL OR (return_requested_at IS NOT NULL AND returned_at >= return_requested_at));