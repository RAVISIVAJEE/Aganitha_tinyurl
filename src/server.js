const express = require('express');
const path = require('path');
const cors = require('cors');
const { nanoid } = require('nanoid'); // using v3 for CommonJS support
const { query } = require('./db');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// --- API Routes ---

// Health Check
app.get('/healthz', async (req, res) => {
  try {
    await query('SELECT 1');
    res.status(200).json({ ok: true, version: '1.0', db: 'connected' });
  } catch (err) {
    res.status(503).json({ ok: false, error: 'Database disconnected' });
  }
});

// List Links
app.get('/api/links', async (req, res) => {
  try {
    const result = await query('SELECT * FROM links ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Create Link
app.post('/api/links', async (req, res) => {
  const { url, code: customCode } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    // Validate URL
    new URL(url);
  } catch (e) {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  let code = customCode;

  try {
    if (code) {
      // Validate custom code
      if (!/^[A-Za-z0-9]{6,8}$/.test(code)) {
        return res.status(400).json({ error: 'Code must be 6-8 alphanumeric characters' });
      }
      // Check collision
      const existing = await query('SELECT code FROM links WHERE code = $1', [code]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'Code already exists' });
      }
    } else {
      // Generate unique code
      code = nanoid(6);
    }

    await query(
      'INSERT INTO links (code, original_url) VALUES ($1, $2)',
      [code, url]
    );

    res.status(201).json({ code, original_url: url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Get Single Link Stats
app.get('/api/links/:code', async (req, res) => {
  try {
    const result = await query('SELECT * FROM links WHERE code = $1', [req.params.code]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Link not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Delete Link
app.delete('/api/links/:code', async (req, res) => {
  try {
    const result = await query('DELETE FROM links WHERE code = $1 RETURNING *', [req.params.code]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Link not found' });
    }
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- Page Routes ---

// Stats Page (Serve HTML)
app.get('/code/:code', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/stats.html'));
});

// Redirect Logic (Must be last)

// Handle HEAD requests without incrementing clicks (browsers/proxies may probe with HEAD)
app.head('/:code', async (req, res) => {
  const { code } = req.params;

  // Ignore favicon or static assets if they slip through
  if (code === 'favicon.ico') return res.status(404).end();

  try {
    const result = await query(
      'SELECT original_url FROM links WHERE code = $1',
      [code]
    );

    if (result.rows.length === 0) {
      return res.status(404).end();
    }

    // Redirect (Express will send a Location header; HEAD responses have no body)
    return res.redirect(result.rows[0].original_url);
  } catch (err) {
    console.error(err);
    return res.status(500).end();
  }
});

// GET requests: increment clicks only for real navigations, ignoring prefetch/no-op probes
app.get('/:code', async (req, res) => {
  const { code } = req.params;

  // Ignore favicon or static assets if they slip through
  if (code === 'favicon.ico') return res.status(404).end();

  // Detect prefetch/probe requests and non-HTML consumers to avoid double-counting:
  const purpose = (req.get('Purpose') || '').toLowerCase();
  const secFetchMode = (req.get('sec-fetch-mode') || '').toLowerCase();
  const accept = (req.get('Accept') || '').toLowerCase();

  const isPrefetch = purpose === 'prefetch' || secFetchMode === 'prefetch';
  const isLikelyNonNavigation = !accept.includes('text/html');

  try {
    if (isPrefetch || isLikelyNonNavigation) {
      // Don't increment for prefetches or non-HTML probes; just resolve and redirect.
      const result = await query(
        'SELECT original_url FROM links WHERE code = $1',
        [code]
      );

      if (result.rows.length === 0) {
        return res.status(404).send('Link not found');
      }

      return res.redirect(result.rows[0].original_url);
    }

    // Real navigation: increment clicks
    const result = await query(
      'UPDATE links SET clicks = clicks + 1, last_clicked_at = NOW() WHERE code = $1 RETURNING original_url',
      [code]
    );

    if (result.rows.length === 0) {
      return res.status(404).send('Link not found');
    }

    res.redirect(result.rows[0].original_url);
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal Server Error');
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});