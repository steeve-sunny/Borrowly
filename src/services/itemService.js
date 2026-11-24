const ITEM_FIELDS = ['name', 'category', 'description', 'owner_id'];

function validId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function validateItem(body) {
  const errors = [];
  const item = {};

  for (const field of ITEM_FIELDS) {
    const value = body?.[field];
    if (field === 'owner_id') {
      const ownerId = validId(value);
      if (ownerId === null) errors.push('owner_id must be a positive integer');
      else item.owner_id = ownerId;
    } else if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`${field} is required`);
    } else {
      item[field] = value.trim();
    }
  }

  return { item, errors };
}

function createItemHandlers(db) {
  async function create(req, res) {
    const { item, errors } = validateItem(req.body);
    if (errors.length) return res.status(400).json({ error: 'Invalid item', details: errors });

    try {
      const result = await db.query(
        `INSERT INTO items (name, category, description, owner_id)
         VALUES ($1, $2, $3, $4) RETURNING id, name, category, description, owner_id, is_available`,
        [item.name, item.category, item.description, item.owner_id]
      );
      return res.status(201).json(result.rows[0]);
    } catch (error) {
      return res.status(500).json({ error: 'Could not create item' });
    }
  }

  async function list(req, res) {
    const conditions = [];
    const values = [];
    const search = typeof req.query?.q === 'string' ? req.query.q.trim() : '';

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(name ILIKE $${values.length} OR description ILIKE $${values.length})`);
    }
    if (typeof req.query?.category === 'string' && req.query.category.trim()) {
      values.push(req.query.category.trim());
      conditions.push(`category ILIKE $${values.length}`);
    }
    if (req.query?.available === 'true' || req.query?.available === 'false') {
      values.push(req.query.available === 'true');
      conditions.push(`is_available = $${values.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    try {
      const result = await db.query(
        `SELECT id, name, category, description, owner_id, is_available
         FROM items ${where} ORDER BY id DESC`,
        values
      );
      return res.status(200).json(result.rows);
    } catch (error) {
      return res.status(500).json({ error: 'Could not list items' });
    }
  }

  async function getById(req, res) {
    const id = validId(req.params?.id);
    if (id === null) return res.status(400).json({ error: 'Item id must be a positive integer' });

    try {
      const result = await db.query(
        `SELECT id, name, category, description, owner_id, is_available
         FROM items WHERE id = $1`,
        [id]
      );
      if (!result.rows.length) return res.status(404).json({ error: 'Item not found' });
      return res.status(200).json(result.rows[0]);
    } catch (error) {
      return res.status(500).json({ error: 'Could not retrieve item' });
    }
  }

  return { create, list, getById };
}

module.exports = { createItemHandlers, validateItem };
