# Super Metabase MCP — Architecture & Implementation Plan

> A super-powered MCP server that connects any AI (Hermes, Claude, ChatGPT) to Metabase
> with built-in memory, dashboard orchestration, and deep data analytics.

---

## Why This Exists

Existing Metabase MCP servers (enessari 134 tools, easecloudio 96 tools) are **CRUD-only**:

```
❌ They expose raw API calls — "create_card", "delete_dashboard"
❌ No context — AI must remember what it built across sessions
❌ No intelligence — queries pass through without validation or insight
❌ No orchestration — building a dashboard = 15+ manual tool calls
```

**Super Metabase MCP fixes all of this.**

---

## Architecture: 4 Layers

```
┌──────────────────────────────────────────────────────────┐
│              SUPER METABASE MCP SERVER                    │
│                                                           │
│  ┌──────────────────────────────────────────────┐       │
│  │  LAYER 1: Core Metabase API Bridge (134 tools)│       │
│  │  ──────────────────────────────────────────   │       │
│  │  (ported from enessari/metabase-ai-assistant)  │       │
│  │  - Database Operations: 25 tools              │       │
│  │  - Card Management:     12 tools              │       │
│  │  - Dashboard Management: 14 tools             │       │
│  │  - User & Permissions:   10 tools             │       │
│  │  - AI SQL Features:      5 tools              │       │
│  │  - Metadata Analytics:   14 tools             │       │
│  └──────────────────────────────────────────────┘       │
│                                                           │
│  ┌──────────────────────────────────────────────┐       │
│  │  LAYER 2: Dashboard Orchestrator             │       │
│  │  ──────────────────────────────────────────   │       │
│  │  Goal → Multi-card dashboard in one call      │       │
│  │  - orchestrate_dashboard(goal, data)          │       │
│  │  - orchestrate_card(goal, query, viz)         │       │
│  │  - auto_layout(cards, grid_size)              │       │
│  │  - suggest_chart_type(query_result)           │       │
│  └──────────────────────────────────────────────┘       │
│                                                           │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  LAYER 3: Memory (Component State Store)             │ │
│  │  ──────────────────────────────────────────           │ │
│  │  SQLite-backed persistent memory across sessions      │ │
│  │  Tables:                                               │ │
│  │  - components: id, type, query, viz, dashboard_id     │ │
│  │  - dashboards: id, title, description, layout_json    │ │
│  │  - insights: id, component_id, text, metadata         │ │
│  │  - sessions: id, created_components[], goals[]        │ │
│  │                                                       │ │
│  │  Tools:                                                │ │
│  │  - memory_save_component(id, meta)                    │ │
│  │  - memory_get_component(id)                           │ │
│  │  - memory_list_components(filters)                    │ │
│  │  - memory_search(query)  — semantic-ish search        │ │
│  │  - memory_get_dashboard_layout(dashboard_id)           │ │
│  │  - memory_get_insights(component_id)                  │ │
│  └─────────────────────────────────────────────────────┘ │
│                                                           │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  LAYER 4: Data Analytics Engine                      │ │
│  │  ──────────────────────────────────────────           │ │
│  │  Deep thinking on every query/data request:           │ │
│  │                                                       │ │
│  │  Pre-Query:                                           │ │
│  │  - analyze_goal(goal) → breakdown sub-questions       │ │
│  │  - validate_query(goal, sql) → does it answer it?     │ │
│  │  - optimize_query(sql) → add missing aggregations     │ │
│  │                                                       │ │
│  │  Post-Query:                                          │ │
│  │  - generate_insight(data) → trend, anomaly, compare   │ │
│  │  - suggest_visualization(data) → bar, line, pie, etc  │ │
│  │  - detect_anomaly(series, threshold)                  │ │
│  │  - compare_segments(data, dimension)                  │ │
│  │  - analyze_trend(data, metric, period)                │ │
│  └─────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

---

## Data Flow

```
User: "Buat dashboard monitoring Q1 2025"
│
▼
┌─────────────────────────────────────┐
│ AI Client (Claude/Hermes/ChatGPT)   │
│ Calls: orchestrate_dashboard(goal)  │
└─────────┬───────────────────────────┘
          │
          ▼
┌─────────────────────────────────────┐
│ LAYER 2: Orchestrator               │
│ 1. Analyze goal → breakdown cards   │
│ 2. Call Layer 4 for each card       │
│    - Tren penjualan → line chart    │
│    - Top produk    → bar chart      │
│    - Region        → pie chart      │
│ 3. Call Layer 1 to create cards     │
│ 4. Call Layer 1 to layout dashboard │
│ 5. Call Layer 3 to store state      │
└─────────────────────────────────────┘
          │
          ▼
┌─────────────────────────────────────┐
│ LAYER 3: Memory                     │
│ Saves:                              │
│ - dashboard {id, title, layout}     │
│ -   card_1 {id, type, query, pos}   │
│ -   card_2 {id, type, query, pos}   │
│ - insights for each card            │
└─────────────────────────────────────┘
          │
          ▼
User: "Tambah chart perbandingan region"
│
▼
┌─────────────────────────────────────┐
│ Layer 3: memory_get_dashboard()     │
│ → "Already has: trend, top, region" │
│ Layer 2: "Add comparison chart"     │
│ → Creates missing chart at position │
└─────────────────────────────────────┘
```

---

## Memory Schema (SQLite)

```sql
-- Components (cards, charts, tables)
CREATE TABLE components (
  id            TEXT PRIMARY KEY,
  type          TEXT NOT NULL,       -- 'card', 'dashboard', 'chart'
  name          TEXT NOT NULL,
  description   TEXT,
  query         TEXT,                -- SQL or MBQL
  viz_type      TEXT,                -- 'bar', 'line', 'pie', 'table', 'map', etc.
  dashboard_id  TEXT,
  position      TEXT,                -- JSON: {x, y, w, h}
  filters       TEXT,                -- JSON array
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now')),
  metadata      TEXT                 -- JSON: arbitrary extra data
);

-- Dashboards (top-level containers)
CREATE TABLE dashboards (
  id            TEXT PRIMARY KEY,
  metabase_id   INTEGER,             -- ID in Metabase
  title         TEXT NOT NULL,
  description   TEXT,
  layout_json   TEXT,                -- Full layout state
  created_by    TEXT,
  session_id    TEXT,
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now'))
);

-- Insights (generated analytics)
CREATE TABLE insights (
  id            TEXT PRIMARY KEY,
  component_id  TEXT REFERENCES components(id),
  type          TEXT,                -- 'trend', 'anomaly', 'comparison', 'summary'
  text          TEXT NOT NULL,       -- Human-readable insight
  data_snapshot TEXT,                -- JSON: supporting data
  confidence    REAL,                -- 0-1 score
  created_at    TEXT DEFAULT (datetime('now'))
);

-- Sessions (user interaction context)
CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,
  goals           TEXT,              -- JSON array of user goals
  created_components TEXT,           -- JSON array of component IDs
  context         TEXT,              -- JSON: session-level context
  created_at      TEXT DEFAULT (datetime('now')),
  updated_at      TEXT DEFAULT (datetime('now'))
);
```

---

## Orchestrator Logic (`orchestrate_dashboard`)

```javascript
function orchestrate_dashboard(goal, options = {}) {
  // Step 1: Analyze goal
  const breakdown = analyzeGoal(goal);
  // → [{title, metric, dimension, viz_type}, ...]

  // Step 2: Generate queries for each sub-card
  const cards = breakdown.map(card => ({
    ...card,
    query: generateQuery(card.metric, card.dimension, options.filters),
  }));

  // Step 3: Create cards in Metabase
  const createdCards = cards.map(card =>
    mb_create_card({ name: card.title, query: card.query, viz: card.viz_type })
  );

  // Step 4: Auto-layout on grid
  const layout = autoLayout(createdCards, options.grid || { cols: 12 });

  // Step 5: Create dashboard
  const dashboard = mb_create_dashboard({
    title: options.title || goal,
    description: options.description || '',
  });

  // Step 6: Add cards to dashboard with positions
  createdCards.forEach((card, i) => {
    mb_add_card_to_dashboard(dashboard.id, card.id, layout[i]);
  });

  // Step 7: Save to memory
  memory_save_dashboard({
    id: dashboard.id, metabase_id: dashboard.metabase_id,
    title: dashboard.title, layout_json: JSON.stringify(layout),
  });
  createdCards.forEach(card => memory_save_component(card));

  return { dashboard, cards, layout };
}
```

---

## Analytics Engine Examples

### `generate_insight(data)`
```javascript
Input: [{month: 'Jan', revenue: 100}, {month: 'Feb', revenue: 120}, ...]
Output: {
  trend: "upward",
  pct_change: 15.3,
  direction: "growing",
  summary: "Revenue grew 15.3% over the period",
  best_period: "March",
  worst_period: "January",
  volatility: "low"
}
```

### `suggest_visualization(data)`
```javascript
Input: query result with columns and rows
Output: {
  recommended: "line",
  reason: "Time-series data with continuous metric",
  alternatives: ["bar", "area"],
  config: {
    x_axis: "month",
    y_axis: "revenue",
    series: null
  }
}
```

---

## Tech Stack

| Component | Choice | Why |
|-----------|--------|-----|
| Runtime | Node.js 18+ | Best MCP SDK support |
| Language | TypeScript (strict) | Type safety for complex logic |
| MCP SDK | @modelcontextprotocol/sdk v1.26+ | Latest standards |
| Database | better-sqlite3 | Embedded, zero-config, fast |
| HTTP | Express (existing) | For health check & remote MCP |
| Auth | Metabase API Key + Session | Inherited from MB |
| Package | npm + npx | One-command install |
| CI | GitHub Actions | Test on push |

---

## Implementation Order

### Phase 1: Foundation (Day 1)
- [x] Fork enessari/metabase-ai-assistant → super-metabase-mcp
- [ ] Rename package, update README
- [ ] Install SQLite dependency
- [ ] Create memory module with tables
- [ ] Test basic connectivity

### Phase 2: Memory Layer (Day 1-2)
- [ ] Implement all memory tools
- [ ] Session management
- [ ] Cross-session component lookup
- [ ] Dashboard layout persistence

### Phase 3: Analytics Engine (Day 2-3)
- [ ] Insight generation from query results
- [ ] Visualization suggestions
- [ ] Anomaly detection
- [ ] Trend analysis
- [ ] Goal breakdown

### Phase 4: Orchestrator (Day 3-4)
- [ ] Dashboard orchestration tool
- [ ] Auto-layout algorithm
- [ ] Card grouping & linking
- [ ] Goal-to-card decomposition

### Phase 5: Polish (Day 4-5)
- [ ] Tool annotations for MCP
- [ ] Structured output schemas
- [ ] Error handling & recovery
- [ ] README with examples
- [ ] GitHub Actions CI

---

## Tool Manifest (NEW tools only)

```
Core Bridge (134 tools from enessari) — unchanged

Memory (6 tools):
  memory_save_component
  memory_get_component
  memory_list_components
  memory_search
  memory_get_dashboard_layout
  memory_get_insights

Orchestrator (3 tools):
  orchestrate_dashboard
  orchestrate_card
  auto_layout

Analytics (6 tools):
  analyze_goal
  generate_insight
  suggest_visualization
  detect_anomaly
  compare_segments
  analyze_trend

Total: ~149 tools
```

---

## Naming Convention

Tools follow consistent prefix pattern:
- `mb_*` — Core Metabase operations (existing)
- `memory_*` — Memory/state operations (new)
- `orchestrate_*` — Dashboard orchestration (new)
- `analyze_*` — Analytics engine (new)

---

## GitHub Repo

- **Name:** `Super-Metabase-MCP`
- **Description:** A super-powered MCP server that connects any AI (Hermes, Claude, ChatGPT) to Metabase with built-in memory, dashboard orchestration, and deep data analytics.
- **Topics:** mcp, metabase, ai, analytics, bi, mcp-server
