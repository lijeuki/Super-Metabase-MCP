import { logger } from '../../utils/logger.js';

export class AnalyticsEngineHandler {
  constructor() {
    logger.info('Analytics Engine initialized');
  }

  routes() {
    return {
      'analyze_goal': (args) => this.handleAnalyzeGoal(args),
      'generate_insight': (args) => this.handleGenerateInsight(args),
      'suggest_visualization': (args) => this.handleSuggestVisualization(args),
      'detect_anomaly': (args) => this.handleDetectAnomaly(args),
      'compare_segments': (args) => this.handleCompareSegments(args),
      'analyze_trend': (args) => this.handleAnalyzeTrend(args),
    };
  }

  async handleAnalyzeGoal(args) {
    const goal = (args.goal || '').toLowerCase();
    const breakdown = [];

    // Smart goal analysis based on keywords
    if (goal.includes('tren') || goal.includes('trend') || goal.includes('perubahan') || goal.includes('growth') || goal.includes('pertumbuhan')) {
      breakdown.push({ sub_goal: 'Tren perubahan', suggested_query: 'SELECT time_period, SUM(metric) FROM data GROUP BY time_period ORDER BY time_period', viz_type: 'line' });
    }
    if (goal.includes('perbandingan') || goal.includes('compare') || goal.includes('vs') || goal.includes('terbanyak') || goal.includes('top') || goal.includes('tertinggi')) {
      breakdown.push({ sub_goal: 'Perbandingan per dimensi', suggested_query: 'SELECT dimension, SUM(metric) as total FROM data GROUP BY dimension ORDER BY total DESC', viz_type: 'bar' });
    }
    if (goal.includes('distribusi') || goal.includes('distribution') || goal.includes('pie') || goal.includes('proporsi') || goal.includes('persentase')) {
      breakdown.push({ sub_goal: 'Distribusi proporsi', suggested_query: 'SELECT category, COUNT(*) as count FROM data GROUP BY category ORDER BY count DESC', viz_type: 'pie' });
    }
    if (goal.includes('detail') || goal.includes('list') || goal.includes('tabel') || goal.includes('table') || goal.includes('semua')) {
      breakdown.push({ sub_goal: 'Data detail', suggested_query: 'SELECT * FROM data LIMIT 100', viz_type: 'table' });
    }
    if (goal.includes('summary') || goal.includes('ringkasan') || goal.includes('kpi') || goal.includes('total') || goal.includes('overview')) {
      breakdown.push({ sub_goal: 'Ringkasan KPI', suggested_query: 'SELECT COUNT(*) as total, SUM(metric) as total_metric, AVG(metric) as avg_metric FROM data', viz_type: 'number' });
    }
    if (goal.includes('region') || goal.includes('provinsi') || goal.includes('wilayah') || goal.includes('kota') || goal.includes('map') || goal.includes('peta')) {
      breakdown.push({ sub_goal: 'Perbandingan per wilayah', suggested_query: 'SELECT region, SUM(metric) as total FROM data GROUP BY region ORDER BY total DESC', viz_type: 'bar' });
    }
    if (goal.includes('anomali') || goal.includes('anomaly') || goal.includes('outlier') || goal.includes('pencilan')) {
      breakdown.push({ sub_goal: 'Deteksi anomali', suggested_query: 'SELECT period, metric, AVG(metric) OVER() as avg, metric - AVG(metric) OVER() as deviation FROM data ORDER BY ABS(deviation) DESC', viz_type: 'bar' });
    }
    if (goal.includes('month') || goal.includes('bulan') || goal.includes('year') || goal.includes('tahun') || goal.includes('quarter') || goal.includes('kuartal')) {
      if (!breakdown.find(b => b.viz_type === 'line')) {
        breakdown.push({ sub_goal: 'Tren waktu', suggested_query: 'SELECT period, SUM(metric) as total FROM data GROUP BY period ORDER BY period', viz_type: 'line' });
      }
    }

    // If no specific keywords matched, provide generic breakdown
    if (breakdown.length === 0) {
      breakdown.push(
        { sub_goal: 'Ikhtisar data', suggested_query: 'SELECT COUNT(*) as total, COUNT(DISTINCT dimension) as unique_dimensions FROM data', viz_type: 'number' },
        { sub_goal: 'Distribusi', suggested_query: 'SELECT category, COUNT(*) as count FROM data GROUP BY category ORDER BY count DESC', viz_type: 'bar' }
      );
    }

    return {
      content: [{ type: 'text', text: `Goal analysis: ${breakdown.length} sub-queries identified\n${breakdown.map((b, i) => `${i+1}. ${b.sub_goal} (${b.viz_type})`).join('\n')}` }],
      structuredContent: { goal: args.goal, breakdown, count: breakdown.length },
    };
  }

  async handleGenerateInsight(args) {
    const data = args.data || [];
    if (!data.length) {
      return { content: [{ type: 'text', text: 'No data to analyze' }], structuredContent: { insight: null } };
    }

    // Determine metric columns (numeric) and dimension columns
    const sample = data[0];
    const numericCols = Object.keys(sample).filter(k => typeof sample[k] === 'number' && !k.match(/id$/i));
    const dimCols = Object.keys(sample).filter(k => !numericCols.includes(k) && !k.match(/id$/i));
    const metricCol = numericCols[0];
    const dimCol = dimCols[0];

    if (!metricCol) {
      return { content: [{ type: 'text', text: 'No numeric metric found in data' }], structuredContent: { insight: { summary: 'Data has no numeric columns to analyze' } } };
    }

    const values = data.map(r => ({ label: r[dimCol] || '', value: Number(r[metricCol]) || 0 }));
    const total = values.reduce((s, v) => s + v.value, 0);
    const avg = total / values.length;
    const max = Math.max(...values.map(v => v.value));
    const min = Math.min(...values.map(v => v.value));
    const maxItem = values.find(v => v.value === max);
    const minItem = values.find(v => v.value === min);

    // Trend detection
    let trend = 'stable', direction = 'stable', pctChange = 0;
    if (values.length >= 2) {
      const first = values[0].value;
      const last = values[values.length - 1].value;
      if (first > 0) pctChange = ((last - first) / first) * 100;
      if (pctChange > 5) { trend = 'upward'; direction = 'growing'; }
      else if (pctChange < -5) { trend = 'downward'; direction = 'declining'; }
    }

    // Volatility
    const variance = values.reduce((s, v) => s + Math.pow(v.value - avg, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);
    const volatility = stdDev / (avg || 1);

    let summary = '';
    if (values.length >= 2) {
      summary = `${metricCol} ${direction === 'growing' ? 'meningkat' : direction === 'declining' ? 'menurun' : 'stabil'}`;
      if (Math.abs(pctChange) > 0) summary += ` sebesar ${Math.abs(pctChange).toFixed(1)}%`;
      summary += `. Rata-rata: ${avg.toFixed(1)}, Total: ${total.toFixed(0)}`;
      if (maxItem) summary += `. Tertinggi: ${maxItem.label} (${maxItem.value.toFixed(0)})`;
      if (minItem) summary += `. Terendah: ${minItem.label} (${minItem.value.toFixed(0)})`;
    }

    return {
      content: [{ type: 'text', text: summary }],
      structuredContent: {
        insight: {
          trend, direction, pct_change: Math.round(pctChange * 10) / 10,
          summary, avg: Math.round(avg * 100) / 100,
          total: Math.round(total * 100) / 100,
          min: { label: minItem?.label, value: min },
          max: { label: maxItem?.label, value: max },
          volatility: volatility < 0.1 ? 'low' : volatility < 0.3 ? 'medium' : 'high',
          data_points: values.length,
        }
      },
    };
  }

  async handleSuggestVisualization(args) {
    const data = args.data || [];
    if (!data.length) {
      return { content: [{ type: 'text', text: 'No data to analyze' }], structuredContent: { recommendation: { recommended: 'table', reason: 'No data available' } } };
    }

    const sample = data[0];
    const cols = Object.keys(sample);
    const numericCols = cols.filter(k => typeof sample[k] === 'number');
    const textCols = cols.filter(k => typeof sample[k] === 'string' || typeof sample[k] === 'number' && k.match(/id$/i));
    const dateCols = cols.filter(k => typeof sample[k] === 'string' && (k.match(/date|time|month|year|tahun|bulan|periode|period/i) || !isNaN(Date.parse(sample[k]))));

    let recommended = 'table';
    let reason = 'Default: table view';
    const alternatives = [];

    if (numericCols.length >= 1 && dateCols.length >= 1) {
      recommended = 'line';
      reason = `Time-series data detected: ${dateCols[0]} over time with numeric metrics`;
      alternatives.push('bar', 'area');
    } else if (numericCols.length >= 1 && textCols.length >= 1 && data.length <= 20) {
      recommended = 'bar';
      reason = `Categorical comparison: ${textCols[0]} vs ${numericCols[0]}`;
      alternatives.push('pie', 'table');
    } else if (numericCols.length >= 1 && data.length <= 10) {
      recommended = 'pie';
      reason = `Distribution: ${textCols[0] || 'categories'} by proportion`;
      alternatives.push('bar', 'donut');
    } else if (numericCols.length >= 2) {
      recommended = 'scatter';
      reason = `Multi-metric comparison: ${numericCols[0]} vs ${numericCols[1]}`;
      alternatives.push('bar', 'table');
    }

    return {
      content: [{ type: 'text', text: `Recommended: ${recommended} - ${reason}` }],
      structuredContent: {
        recommendation: { recommended, reason, alternatives },
        data_profile: { columns: cols.length, numeric: numericCols.length, text: textCols.length, dates: dateCols.length, rows: data.length },
        config: { x_axis: dateCols[0] || textCols[0] || null, y_axis: numericCols[0] || null, series: numericCols.length > 1 ? numericCols[1] : null },
      },
    };
  }

  async handleDetectAnomaly(args) {
    const data = args.data || [];
    if (!data.length) return { content: [{ type: 'text', text: 'No data' }], structuredContent: { anomalies: [] } };

    const sample = data[0];
    const metricCol = Object.keys(sample).find(k => typeof sample[k] === 'number' && !k.match(/id$/i));
    if (!metricCol) return { content: [{ type: 'text', text: 'No metric column' }], structuredContent: { anomalies: [] } };

    const values = data.map((r, i) => ({ index: i, label: r[Object.keys(sample).find(k => k !== metricCol)] || `row_${i}`, value: Number(r[metricCol]) || 0 }));
    const avg = values.reduce((s, v) => s + v.value, 0) / values.length;
    const stdDev = Math.sqrt(values.reduce((s, v) => s + Math.pow(v.value - avg, 2), 0) / values.length);
    const threshold = args.threshold || 2;

    const anomalies = values
      .map(v => ({ ...v, deviation: (v.value - avg) / (stdDev || 1), expected: avg }))
      .filter(v => Math.abs(v.deviation) > threshold)
      .map(v => ({
        period: v.label,
        value: v.value,
        expected: Math.round(v.expected * 100) / 100,
        deviation: Math.round(v.deviation * 100) / 100,
        severity: Math.abs(v.deviation) > 3 ? 'high' : 'medium',
        direction: v.value > v.expected ? 'above' : 'below',
      }));

    return {
      content: [{ type: 'text', text: anomalies.length ? `Found ${anomalies.length} anomalies (threshold: ${threshold}σ)` : 'No anomalies detected' }],
      structuredContent: { anomalies, threshold, metric: metricCol, mean: Math.round(avg * 100) / 100, std_dev: Math.round(stdDev * 100) / 100 },
    };
  }

  async handleCompareSegments(args) {
    const data = args.data || [];
    if (!data.length) return { content: [{ type: 'text', text: 'No data' }], structuredContent: { segments: [] } };

    const sample = data[0];
    const metricCol = Object.keys(sample).find(k => typeof sample[k] === 'number' && !k.match(/id$/i));
    const dimCol = Object.keys(sample).find(k => !metricCol && k !== 'id');

    if (!metricCol || !dimCol) return { content: [{ type: 'text', text: 'Need at least one dimension and one metric' }], structuredContent: { segments: [] } };

    const total = data.reduce((s, r) => s + (Number(r[metricCol]) || 0), 0);
    const segments = data.map(r => ({
      name: r[dimCol] || 'Unknown',
      value: Number(r[metricCol]) || 0,
      pct_of_total: total > 0 ? Math.round((Number(r[metricCol]) || 0) / total * 1000) / 10 : 0,
    })).sort((a, b) => b.value - a.value);

    // Gap analysis: compare highest vs lowest
    const gapAnalysis = segments.length >= 2 ? {
      highest: segments[0],
      lowest: segments[segments.length - 1],
      ratio: segments[segments.length - 1].value > 0 ? (segments[0].value / segments[segments.length - 1].value).toFixed(1) : '∞',
      concentration: segments[0].pct_of_total > 50 ? 'high' : segments[0].pct_of_total > 30 ? 'medium' : 'low',
    } : null;

    return {
      content: [{ type: 'text', text: `${segments.length} segments analyzed. Top: ${segments[0]?.name} (${segments[0]?.pct_of_total}%)` }],
      structuredContent: { segments, gap_analysis: gapAnalysis, metric: metricCol, total },
    };
  }

  async handleAnalyzeTrend(args) {
    const data = args.data || [];
    if (!data.length) return { content: [{ type: 'text', text: 'No data' }], structuredContent: { direction: 'unknown' } };

    const sample = data[0];
    const metricCol = Object.keys(sample).find(k => typeof sample[k] === 'number');
    if (!metricCol) return { content: [{ type: 'text', text: 'No numeric metric' }], structuredContent: { direction: 'unknown' } };

    const values = data.map(r => ({ label: r[Object.keys(sample).find(k => k !== metricCol)] || '', value: Number(r[metricCol]) || 0 }));
    
    // Trend strength calculation using linear regression approximation
    const n = values.length;
    const indices = values.map((_, i) => i);
    const meanX = (n - 1) / 2;
    const meanY = values.reduce((s, v) => s + v.value, 0) / n;
    const slope = indices.reduce((s, i) => s + (i - meanX) * (values[i].value - meanY), 0) / indices.reduce((s, i) => s + Math.pow(i - meanX, 2), 0);
    
    const ssRes = values.reduce((s, v, i) => s + Math.pow(v.value - (meanY + slope * (i - meanX)), 2), 0);
    const ssTot = values.reduce((s, v) => s + Math.pow(v.value - meanY, 2), 0);
    const rSquared = ssTot > 0 ? 1 - ssRes / ssTot : 0;
    
    const direction = slope > 0.01 ? 'upward' : slope < -0.01 ? 'downward' : 'stable';
    const strength = rSquared > 0.7 ? 'strong' : rSquared > 0.3 ? 'moderate' : 'weak';

    // YoY / QoQ if we can detect periods
    let yoyChange = null, qoqChange = null;
    if (n >= 12) {
      const recent12 = values.slice(-12);
      const prev12 = values.slice(-24, -12);
      if (prev12.length >= 12) {
        yoyChange = prev12.reduce((s, v) => s + v.value, 0) > 0
          ? ((recent12.reduce((s, v) => s + v.value, 0) - prev12.reduce((s, v) => s + v.value, 0)) / prev12.reduce((s, v) => s + v.value, 0)) * 100
          : null;
      }
    }
    if (n >= 6) {
      const recent3 = values.slice(-3);
      const prev3 = values.slice(-6, -3);
      if (prev3.length >= 3) {
        qoqChange = prev3.reduce((s, v) => s + v.value, 0) > 0
          ? ((recent3.reduce((s, v) => s + v.value, 0) - prev3.reduce((s, v) => s + v.value, 0)) / prev3.reduce((s, v) => s + v.value, 0)) * 100
          : null;
      }
    }

    return {
      content: [{ type: 'text', text: `Trend: ${direction} (${strength}). ${yoyChange ? `YoY: ${yoyChange.toFixed(1)}%. ` : ''}${qoqChange ? `QoQ: ${qoqChange.toFixed(1)}%.` : ''}` }],
      structuredContent: {
        direction, strength,
        slope: Math.round(slope * 100) / 100,
        r_squared: Math.round(rSquared * 100) / 100,
        yoy_change: yoyChange ? Math.round(yoyChange * 10) / 10 : null,
        qoq_change: qoqChange ? Math.round(qoqChange * 10) / 10 : null,
        data_points: n,
        seasonal: n >= 12 ? 'detectable' : 'insufficient_data',
      },
    };
  }
}
