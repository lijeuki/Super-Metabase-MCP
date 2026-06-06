import { logger } from '../../utils/logger.js';

/**
 * Dashboard Orchestrator - Creates multi-card dashboards from natural language goals.
 * Uses existing Metabase API handlers via metabaseClient to create cards and dashboards.
 */
export class OrchestratorHandler {
  constructor(metabaseClient) {
    this.metabaseClient = metabaseClient;
    logger.info('Orchestrator initialized');
  }

  routes() {
    return {
      'orchestrate_dashboard': (args) => this.handleOrchestrateDashboard(args),
      'orchestrate_card': (args) => this.handleOrchestrateCard(args),
      'auto_layout': (args) => this.handleAutoLayout(args),
    };
  }

  /**
   * Suggest card types based on goal/context keywords
   */
  suggestCardTypes(goal) {
    const g = (goal || '').toLowerCase();
    const types = [];

    if (g.includes('tren') || g.includes('trend') || g.includes('perubahan') || g.includes('change') || g.includes('growth') || g.includes('pertumbuhan')) {
      types.push('line');
    }
    if (g.includes('perbandingan') || g.includes('compare') || g.includes('vs') || g.includes('terbanyak') || g.includes('top') || g.includes('tertinggi')) {
      types.push('bar');
    }
    if (g.includes('distribusi') || g.includes('distribution') || g.includes('pie') || g.includes('proporsi') || g.includes('persentase') || g.includes('share')) {
      types.push('pie');
    }
    if (g.includes('tabel') || g.includes('table') || g.includes('detail') || g.includes('list') || g.includes('semua')) {
      types.push('table');
    }
    if (g.includes('kpi') || g.includes('summary') || g.includes('ringkasan') || g.includes('total') || g.includes('overview')) {
      types.push('number');
    }
    if (g.includes('map') || g.includes('peta') || g.includes('region') || g.includes('provinsi') || g.includes('wilayah') || g.includes('kota')) {
      types.push('bar'); // Use bar as proxy for map
    }
    if (g.includes('anomali') || g.includes('anomaly') || g.includes('outlier')) {
      types.push('bar');
    }

    return [...new Set(types)];
  }

  /**
   * Break a natural language goal into card descriptions
   */
  goalToCards(goal) {
    const g = (goal || '').toLowerCase();
    const cards = [];

    // Monitor/overview dashboards
    if (g.includes('monitor') || g.includes('pantau') || g.includes('dashboard') || g.includes('overview')) {
      cards.push({ title: 'Total KPI', metric: 'count', dimension: 'total', viz: 'number', description: 'Ringkasan total keseluruhan' });
      cards.push({ title: 'Tren', metric: 'trend', dimension: 'time', viz: 'line', description: 'Perubahan dari waktu ke waktu' });
    }

    // Sales/revenue dashboards
    if (g.includes('jual') || g.includes('sales') || g.includes('revenue') || g.includes('pendapatan') || g.includes('omset') || g.includes('transaksi')) {
      cards.push({ title: 'Tren Penjualan', metric: 'revenue', dimension: 'period', viz: 'line', description: 'Perkembangan penjualan per periode' });
      cards.push({ title: 'Top Produk', metric: 'revenue', dimension: 'product', viz: 'bar', description: 'Produk dengan penjualan tertinggi' });
      cards.push({ title: 'Per Wilayah', metric: 'revenue', dimension: 'region', viz: 'bar', description: 'Distribusi penjualan per wilayah' });
    }

    // Student/education analytics
    if (g.includes('siswa') || g.includes('student') || g.includes('murid') || g.includes('abps') || g.includes('putus') || g.includes('sekolah')) {
      cards.push({ title: 'Total Siswa', metric: 'count', dimension: 'total', viz: 'number', description: 'Total siswa dalam pemantauan' });
      cards.push({ title: 'Per Faktor Risiko', metric: 'count', dimension: 'factor', viz: 'bar', description: 'Distribusi faktor risiko' });
      cards.push({ title: 'Per Gender', metric: 'count', dimension: 'gender', viz: 'bar', description: 'Perbandingan berdasarkan gender' });
    }

    // Regional dashboards
    if (g.includes('region') || g.includes('provinsi') || g.includes('wilayah') || g.includes('kota') || g.includes('daerah') || g.includes('kabupaten')) {
      cards.push({ title: 'Perbandingan Wilayah', metric: 'value', dimension: 'region', viz: 'bar', description: 'Perbandingan antar wilayah' });
      cards.push({ title: 'Distribusi', metric: 'count', dimension: 'region', viz: 'pie', description: 'Distribusi per wilayah' });
    }

    // Time-specific
    if (g.match(/q[1-4]/i) || g.match(/202[0-9]/) || g.includes('bulan') || g.includes('tahun')) {
      const period = g.match(/q[1-4]/i)?.[0]?.toUpperCase() || g.match(/202[0-9]/)?.[0] || 'periode';
      if (!cards.find(c => c.viz === 'line')) {
        cards.push({ title: `Tren ${period}`, metric: 'value', dimension: 'period', viz: 'line', description: `Perkembangan selama ${period}` });
      }
    }

    // Default if nothing matched
    if (cards.length === 0) {
      cards.push(
        { title: 'Ikhtisar', metric: 'count', dimension: 'total', viz: 'number', description: 'Ringkasan data keseluruhan' },
        { title: 'Distribusi', metric: 'count', dimension: 'category', viz: 'bar', description: 'Distribusi per kategori' },
        { title: 'Detail', metric: 'all', dimension: 'all', viz: 'table', description: 'Data detail' }
      );
    }

    return cards;
  }

  /**
   * Calculate grid layout for N cards
   */
  autoLayout(count, cols = 12) {
    const positions = [];
    if (count === 0) return positions;

    if (count === 1) {
      positions.push({ x: 0, y: 0, w: cols, h: 6 });
    } else if (count === 2) {
      positions.push({ x: 0, y: 0, w: 6, h: 6 });
      positions.push({ x: 6, y: 0, w: 6, h: 6 });
    } else if (count === 3) {
      positions.push({ x: 0, y: 0, w: 12, h: 4 });  // Full width KPI
      positions.push({ x: 0, y: 4, w: 6, h: 6 });   // Half width chart
      positions.push({ x: 6, y: 4, w: 6, h: 6 });   // Half width chart
    } else if (count === 4) {
      positions.push({ x: 0, y: 0, w: 12, h: 4 });   // KPI row
      positions.push({ x: 0, y: 4, w: 4, h: 6 });    // 3-col grid
      positions.push({ x: 4, y: 4, w: 4, h: 6 });
      positions.push({ x: 8, y: 4, w: 4, h: 6 });
    } else {
      // 5+ cards: first card full-width, rest in grid
      positions.push({ x: 0, y: 0, w: cols, h: 4 });
      const remaining = count - 1;
      const perRow = 3;
      const cardW = Math.floor(cols / perRow);
      for (let i = 0; i < remaining; i++) {
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        positions.push({ x: col * cardW, y: 4 + row * 6, w: cardW, h: 6 });
      }
    }

    return positions;
  }

  async handleOrchestrateDashboard(args) {
    const goal = args.goal || args.title || '';
    if (!goal) throw new Error('Goal or title is required');

    const title = args.title || goal;
    const description = args.description || `Dashboard: ${goal}`;
    const cards = this.goalToCards(goal);
    const layout = this.autoLayout(cards.length);

    // Create dashboard in Metabase
    let dashboard;
    try {
      dashboard = await this.metabaseClient.createDashboard(title, description, args.collection_id);
    } catch (err) {
      logger.error('Failed to create dashboard:', err);
      throw new Error(`Failed to create dashboard: ${err.message}`);
    }

    // Create cards and add to dashboard
    const createdCards = [];
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const pos = layout[i] || { x: 0, y: i * 4, w: 6, h: 6 };
      try {
        const createdCard = await this.metabaseClient.createQuestion(
          card.title,
          card.description,
          args.database_id,
          card.metric === 'count' ? `SELECT COUNT(*) as total FROM data` : `SELECT * FROM data LIMIT 100`,
          args.collection_id
        );
        
        await this.metabaseClient.addCardToDashboard(dashboard.id, createdCard.id, pos);
        createdCards.push({
          id: createdCard.id,
          name: card.title,
          viz_type: card.viz,
          position: pos,
          url: `${process.env.METABASE_URL}/question/${createdCard.id}`,
        });
      } catch (err) {
        logger.warn(`Failed to create card "${card.title}": ${err.message}`);
        createdCards.push({ name: card.title, error: err.message });
      }
    }

    const dashboardUrl = dashboard ? `${process.env.METABASE_URL}/dashboard/${dashboard.id}` : '';

    return {
      content: [{
        type: 'text',
        text: `Dashboard "${title}" created successfully!\n\nURL: ${dashboardUrl}\nCards: ${createdCards.filter(c => !c.error).length}/${cards.length} created\n\n${createdCards.map(c => c.error ? `❌ ${c.name}: ${c.error}` : `✅ ${c.name} (${c.viz_type})`).join('\n')}`,
      }],
      structuredContent: {
        goal,
        dashboard: { id: dashboard?.id, title, url: dashboardUrl },
        cards: createdCards,
        layout,
        card_count: createdCards.length,
      },
    };
  }

  async handleOrchestrateCard(args) {
    if (!args.name) throw new Error('name is required');

    // Auto-detect viz_type if not provided
    let vizType = args.viz_type;
    if (!vizType) {
      const suggested = this.suggestCardTypes(args.name || args.description || '');
      vizType = suggested[0] || 'bar';
    }

    // Auto-generate SQL if query not provided
    let query = args.query;
    if (!query) {
      query = `SELECT * FROM data LIMIT 100`;
    }

    // Create the question/card
    let card;
    try {
      card = await this.metabaseClient.createQuestion(
        args.name,
        args.description || '',
        args.database_id,
        query,
        args.collection_id
      );
    } catch (err) {
      throw new Error(`Failed to create card: ${err.message}`);
    }

    // Optionally add to dashboard
    let dashboardResult = null;
    if (args.dashboard_id) {
      try {
        const pos = args.position || { x: 0, y: 0, w: 6, h: 6 };
        await this.metabaseClient.addCardToDashboard(args.dashboard_id, card.id, pos);
        dashboardResult = { dashboard_id: args.dashboard_id, position: pos };
      } catch (err) {
        logger.warn(`Failed to add card to dashboard: ${err.message}`);
      }
    }

    return {
      content: [{
        type: 'text',
        text: `Card "${card.name}" created (ID: ${card.id})\nViz: ${vizType}\nURL: ${process.env.METABASE_URL}/question/${card.id}${dashboardResult ? `\nAdded to dashboard: ${dashboardResult.dashboard_id}` : ''}`,
      }],
      structuredContent: {
        card: { id: card.id, name: card.name, viz_type: vizType, url: `${process.env.METABASE_URL}/question/${card.id}` },
        query,
        dashboard: dashboardResult,
      },
    };
  }

  async handleAutoLayout(args) {
    const count = args.count || args.cards?.length || 0;
    const cols = args.cols || 12;

    if (count === 0) throw new Error('count or cards array is required');

    const layout = this.autoLayout(count, cols);

    return {
      content: [{ type: 'text', text: `Generated layout for ${count} cards on ${cols}-col grid\n${layout.map((p, i) => `Card ${i+1}: x=${p.x} y=${p.y} w=${p.w} h=${p.h}`).join('\n')}` }],
      structuredContent: { layout, count, grid_cols: cols },
    };
  }
}
