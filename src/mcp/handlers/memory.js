import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger.js';

const MEMORY_DIR = path.join(process.env.HOME || process.env.USERPROFILE || '/tmp', '.super-metabase-mcp');
const DB_PATH = path.join(MEMORY_DIR, 'memory.db');

let dbInstance = null;

function getDb() {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(MEMORY_DIR, { recursive: true });
  dbInstance = new Database(DB_PATH);
  dbInstance.pragma('journal_mode = WAL');
  initTables();
  return dbInstance;
}

function initTables() {
  const db = dbInstance;
  db.exec(`
    CREATE TABLE IF NOT EXISTS components (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      query TEXT DEFAULT '',
      viz_type TEXT DEFAULT 'table',
      dashboard_id TEXT,
      position TEXT DEFAULT '{}',
      filters TEXT DEFAULT '[]',
      metadata TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dashboards (
      id TEXT PRIMARY KEY,
      metabase_id INTEGER,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      layout_json TEXT DEFAULT '{}',
      created_by TEXT DEFAULT '',
      session_id TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS insights (
      id TEXT PRIMARY KEY,
      component_id TEXT REFERENCES components(id),
      type TEXT DEFAULT 'summary',
      text TEXT NOT NULL,
      data_snapshot TEXT DEFAULT '{}',
      confidence REAL DEFAULT 0.5,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      goals TEXT DEFAULT '[]',
      created_components TEXT DEFAULT '[]',
      context TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
}

export class MemoryHandler {
  constructor() {
    this.db = getDb();
    logger.info(`Memory store initialized at ${DB_PATH}`);
  }

  routes() {
    return {
      'memory_save_component': (args) => this.handleSaveComponent(args),
      'memory_get_component': (args) => this.handleGetComponent(args),
      'memory_list_components': (args) => this.handleListComponents(args),
      'memory_search': (args) => this.handleSearch(args),
      'memory_get_dashboard_layout': (args) => this.handleGetDashboardLayout(args),
      'memory_get_insights': (args) => this.handleGetInsights(args),
      'memory_save_dashboard': (args) => this.handleSaveDashboard(args),
      'memory_save_insight': (args) => this.handleSaveInsight(args),
      'memory_get_session': (args) => this.handleGetSession(args),
      'memory_save_session': (args) => this.handleSaveSession(args),
    };
  }

  async handleSaveComponent(args) {
    const id = args.id || uuidv4();
    const existing = this.db.prepare('SELECT id FROM components WHERE id = ?').get(id);
    
    if (existing) {
      this.db.prepare(`
        UPDATE components SET type=?, name=?, description=?, query=?, viz_type=?,
          dashboard_id=?, position=?, filters=?, metadata=?, updated_at=datetime('now')
        WHERE id=?
      `).run(
        args.type || 'card', args.name || '', args.description || '', args.query || '',
        args.viz_type || 'table', args.dashboard_id || null,
        JSON.stringify(args.position || {}), JSON.stringify(args.filters || []),
        JSON.stringify(args.metadata || {}), id
      );
    } else {
      this.db.prepare(`
        INSERT INTO components (id, type, name, description, query, viz_type, dashboard_id, position, filters, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, args.type || 'card', args.name || '', args.description || '', args.query || '',
        args.viz_type || 'table', args.dashboard_id || null,
        JSON.stringify(args.position || {}), JSON.stringify(args.filters || []),
        JSON.stringify(args.metadata || {})
      );
    }

    const component = this.db.prepare('SELECT * FROM components WHERE id = ?').get(id);
    return {
      content: [{ type: 'text', text: `Component saved: ${component.name} (${component.id})` }],
      structuredContent: { ...component, position: JSON.parse(component.position || '{}'), filters: JSON.parse(component.filters || '[]'), metadata: JSON.parse(component.metadata || '{}') },
    };
  }

  async handleGetComponent(args) {
    if (!args.id) throw new Error('id is required');
    const component = this.db.prepare('SELECT * FROM components WHERE id = ?').get(args.id);
    if (!component) {
      return { content: [{ type: 'text', text: `Component ${args.id} not found` }] };
    }
    return {
      content: [{ type: 'text', text: `${component.name} (${component.id}): ${component.type} - ${component.viz_type}` }],
      structuredContent: { ...component, position: JSON.parse(component.position || '{}'), filters: JSON.parse(component.filters || '[]'), metadata: JSON.parse(component.metadata || '{}') },
    };
  }

  async handleListComponents(args) {
    let sql = 'SELECT * FROM components WHERE 1=1';
    const params = [];
    if (args.type) { sql += ' AND type=?'; params.push(args.type); }
    if (args.dashboard_id) { sql += ' AND dashboard_id=?'; params.push(args.dashboard_id); }
    if (args.search) { sql += ' AND (name LIKE ? OR description LIKE ? OR query LIKE ?)'; const s = `%${args.search}%`; params.push(s, s, s); }
    sql += ' ORDER BY created_at DESC';
    if (args.limit) { sql += ' LIMIT ?'; params.push(args.limit); }
    
    const components = this.db.prepare(sql).all(...params);
    return {
      content: [{ type: 'text', text: `Found ${components.length} components` }],
      structuredContent: { components: components.map(c => ({ ...c, position: JSON.parse(c.position || '{}'), filters: JSON.parse(c.filters || '[]'), metadata: JSON.parse(c.metadata || '{}') })), count: components.length },
    };
  }

  async handleSearch(args) {
    if (!args.query) throw new Error('query is required');
    const s = `%${args.query}%`;
    const components = this.db.prepare(`
      SELECT * FROM components WHERE name LIKE ? OR description LIKE ? OR query LIKE ?
      ORDER BY updated_at DESC LIMIT ?
    `).all(s, s, s, args.limit || 20);
    
    const dashboards = this.db.prepare(`
      SELECT * FROM dashboards WHERE title LIKE ? OR description LIKE ?
      ORDER BY updated_at DESC LIMIT ?
    `).all(s, s, args.limit || 10);

    const insights = this.db.prepare(`
      SELECT * FROM insights WHERE text LIKE ?
      ORDER BY created_at DESC LIMIT ?
    `).all(s, args.limit || 10);

    return {
      content: [{ type: 'text', text: `Search "${args.query}": ${components.length} components, ${dashboards.length} dashboards, ${insights.length} insights` }],
      structuredContent: { query: args.query, components, dashboards, insights },
    };
  }

  async handleGetDashboardLayout(args) {
    if (!args.dashboard_id) throw new Error('dashboard_id is required');
    const dashboard = this.db.prepare('SELECT * FROM dashboards WHERE id = ?').get(args.dashboard_id);
    const cards = this.db.prepare('SELECT * FROM components WHERE dashboard_id = ? ORDER BY position ASC').all(args.dashboard_id);
    
    if (!dashboard) {
      return { content: [{ type: 'text', text: `Dashboard ${args.dashboard_id} not found` }] };
    }
    return {
      content: [{ type: 'text', text: `Dashboard: ${dashboard.title} (${cards.length} cards)` }],
      structuredContent: { dashboard: { ...dashboard, layout: JSON.parse(dashboard.layout_json || '{}') }, cards: cards.map(c => ({ ...c, position: JSON.parse(c.position || '{}') })) },
    };
  }

  async handleGetInsights(args) {
    if (!args.component_id) throw new Error('component_id is required');
    const insights = this.db.prepare('SELECT * FROM insights WHERE component_id = ? ORDER BY created_at DESC').all(args.component_id);
    return {
      content: [{ type: 'text', text: `Found ${insights.length} insights for component ${args.component_id}` }],
      structuredContent: { component_id: args.component_id, insights, count: insights.length },
    };
  }

  async handleSaveDashboard(args) {
    const id = args.id || uuidv4();
    const existing = this.db.prepare('SELECT id FROM dashboards WHERE id = ?').get(id);
    
    if (existing) {
      this.db.prepare(`
        UPDATE dashboards SET metabase_id=?, title=?, description=?, layout_json=?, created_by=?, session_id=?, updated_at=datetime('now')
        WHERE id=?
      `).run(args.metabase_id || null, args.title, args.description || '', JSON.stringify(args.layout || {}), args.created_by || '', args.session_id || null, id);
    } else {
      this.db.prepare(`
        INSERT INTO dashboards (id, metabase_id, title, description, layout_json, created_by, session_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, args.metabase_id || null, args.title, args.description || '', JSON.stringify(args.layout || {}), args.created_by || '', args.session_id || null);
    }

    const dashboard = this.db.prepare('SELECT * FROM dashboards WHERE id = ?').get(id);
    return {
      content: [{ type: 'text', text: `Dashboard saved: ${dashboard.title} (${dashboard.id})` }],
      structuredContent: dashboard,
    };
  }

  async handleSaveInsight(args) {
    const id = args.id || uuidv4();
    this.db.prepare(`
      INSERT INTO insights (id, component_id, type, text, data_snapshot, confidence)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, args.component_id, args.type || 'summary', args.text, JSON.stringify(args.data || {}), args.confidence || 0.5);
    
    return {
      content: [{ type: 'text', text: `Insight saved: ${args.text?.substring(0, 100)}` }],
      structuredContent: { id, component_id: args.component_id, type: args.type || 'summary', text: args.text },
    };
  }

  async handleGetSession(args) {
    const id = args.id || 'default';
    let session = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
    if (!session) {
      this.db.prepare('INSERT INTO sessions (id) VALUES (?)').run(id);
      session = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
    }
    return {
      content: [{ type: 'text', text: `Session: ${session.id}` }],
      structuredContent: { ...session, goals: JSON.parse(session.goals || '[]'), created_components: JSON.parse(session.created_components || '[]'), context: JSON.parse(session.context || '{}') },
    };
  }

  async handleSaveSession(args) {
    const id = args.id || 'default';
    const existing = this.db.prepare('SELECT id FROM sessions WHERE id = ?').get(id);
    if (existing) {
      this.db.prepare(`
        UPDATE sessions SET goals=?, created_components=?, context=?, updated_at=datetime('now') WHERE id=?
      `).run(JSON.stringify(args.goals || []), JSON.stringify(args.created_components || []), JSON.stringify(args.context || {}), id);
    } else {
      this.db.prepare(`
        INSERT INTO sessions (id, goals, created_components, context) VALUES (?, ?, ?, ?)
      `).run(id, JSON.stringify(args.goals || []), JSON.stringify(args.created_components || []), JSON.stringify(args.context || {}));
    }
    return {
      content: [{ type: 'text', text: `Session saved: ${id}` }],
      structuredContent: { id, goals: args.goals || [], created_components: args.created_components || [] },
    };
  }
}
