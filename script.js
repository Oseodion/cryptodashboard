/* ─────────────────────────────
   CONFIG
───────────────────────────── */
const API = 'https://api.coingecko.com/api/v3';
const FEATURED_IDS = ['bitcoin','ethereum','solana','binancecoin'];
const TOP_COINS_COUNT = 50;

/* ─────────────────────────────
   STATE
───────────────────────────── */
let allCoins = [];
let portfolio = JSON.parse(localStorage.getItem('cvPortfolio') || '[]');
let priceChart = null;
let currentChartCoin = 'bitcoin';
let currentChartDays = 1;
let sparklineCharts = {};

/* ─────────────────────────────
   INIT
───────────────────────────── */
async function init() {
  // Render skeleton/portfolio immediately
  renderPortfolioTable();
  renderFeaturedSkeletons();

  // Fire all requests in parallel — don't block on any of them
  loadGlobalStats();
  loadFeaturedCoins();
  loadTopCoins();
  loadTrending();

  // Chart loads after a short delay to avoid rate limits
  setTimeout(() => loadPriceChart('bitcoin', 1), 800);
  startAutoRefresh();
}

function renderFeaturedSkeletons() {
  // Show mock data immediately while real data loads
  const MOCK = [
    { name:'Bitcoin', symbol:'BTC', price:84200, change:0.8, img:'https://assets.coingecko.com/coins/images/1/small/bitcoin.png' },
    { name:'Ethereum', symbol:'ETH', price:2045, change:1.2, img:'https://assets.coingecko.com/coins/images/279/small/ethereum.png' },
    { name:'Solana', symbol:'SOL', price:142, change:2.1, img:'https://assets.coingecko.com/coins/images/4128/small/solana.png' },
    { name:'BNB', symbol:'BNB', price:580, change:0.5, img:'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png' },
  ];
  const container = document.getElementById('featuredCoins');
  if (!container) return;
  container.innerHTML = MOCK.map(coin => `
    <div class="featured-card" onclick="loadPriceChart('${coin.symbol.toLowerCase()}', 1)">
      <div class="featured-header">
        <img src="${coin.img}" class="featured-img" alt="${coin.name}" onerror="this.style.display='none'"/>
        <div>
          <div class="featured-name">${coin.name}</div>
          <div class="featured-symbol">${coin.symbol}</div>
        </div>
      </div>
      <div class="featured-price">$${coin.price.toLocaleString()}</div>
      <div class="featured-change ${coin.change >= 0 ? 'up' : 'down'}">${coin.change >= 0 ? '+' : ''}${coin.change.toFixed(2)}%</div>
    </div>`).join('');
}

/* ─────────────────────────────
   GLOBAL STATS
───────────────────────────── */
async function loadGlobalStats() {
  // Show fallback immediately
  document.getElementById('globalMcap').textContent = '$2.39T';
  document.getElementById('globalVol').textContent = '$98.4B';
  document.getElementById('btcDom').textContent = '56.0%';
  document.getElementById('activeCoins').textContent = '18,767';
  document.getElementById('activeMarkets').textContent = '1,473';
  const changeEl = document.getElementById('globalMcapChange');
  changeEl.textContent = '-0.27%';
  changeEl.className = 'stat-change down';

  try {
    const res = await fetch(`${API}/global`);
    if (!res.ok) return;
    const { data } = await res.json();
    document.getElementById('globalMcap').textContent = formatLarge(data.total_market_cap.usd);
    document.getElementById('globalVol').textContent = formatLarge(data.total_volume.usd);
    document.getElementById('btcDom').textContent = data.market_cap_percentage.btc.toFixed(1) + '%';
    document.getElementById('activeCoins').textContent = data.active_cryptocurrencies.toLocaleString();
    document.getElementById('activeMarkets').textContent = data.markets.toLocaleString();
    const change = data.market_cap_change_percentage_24h_usd;
    changeEl.textContent = (change >= 0 ? '+' : '') + change.toFixed(2) + '%';
    changeEl.className = 'stat-change ' + (change >= 0 ? 'up' : 'down');
  } catch (e) { console.warn('Global stats API failed, using fallback'); }
}

/* ─────────────────────────────
   FEATURED COINS
───────────────────────────── */
const ACCENT_COLORS = {
  bitcoin: '#f97316',
  ethereum: '#a855f7',
  solana: '#22c55e',
  binancecoin: '#eab308',
};

async function loadFeaturedCoins() {
  const grid = document.getElementById('featuredGrid');
  grid.innerHTML = FEATURED_IDS.map(id => `
    <div class="glass featured-card" id="fc-${id}">
      <div class="skeleton" style="height:36px;width:60%;margin-bottom:14px"></div>
      <div class="skeleton" style="height:28px;width:80%;margin-bottom:8px"></div>
      <div class="skeleton" style="height:50px;margin-top:12px"></div>
    </div>`).join('');

  try {
    const res = await fetch(`${API}/coins/markets?vs_currency=usd&ids=${FEATURED_IDS.join(',')}&order=market_cap_desc&sparkline=true&price_change_percentage=24h`);
    const coins = await res.json();

    coins.forEach(coin => {
      const accent = ACCENT_COLORS[coin.id] || '#00e5ff';
      const change = coin.price_change_percentage_24h;
      const el = document.getElementById(`fc-${coin.id}`);
      if (!el) return;
      el.style.setProperty('--accent-color', accent);
      el.innerHTML = `
        <div class="fc-header">
          <div class="fc-coin">
            <img class="fc-img" src="${coin.image}" alt="${coin.name}" onerror="this.style.display='none'"/>
            <div>
              <div class="fc-name">${coin.name}</div>
              <div class="fc-symbol">${coin.symbol}</div>
            </div>
          </div>
          <span class="fc-change ${change >= 0 ? 'up' : 'down'}">${change >= 0 ? '+' : ''}${change?.toFixed(2)}%</span>
        </div>
        <div class="fc-price">${formatPrice(coin.current_price)}</div>
        <div class="fc-mcap">MCap: ${formatLarge(coin.market_cap)}</div>
        <div class="fc-sparkline"><canvas id="spark-${coin.id}"></canvas></div>`;

      el.onclick = () => openCoinModal(coin.id);

      // Draw sparkline
      if (coin.sparkline_in_7d?.price) {
        drawSparkline(`spark-${coin.id}`, coin.sparkline_in_7d.price, change >= 0 ? '#22c55e' : '#ef4444');
      }
    });
  } catch (e) { console.warn('Featured coins failed', e); }
}

/* ─────────────────────────────
   TOP COINS TABLE
───────────────────────────── */
async function loadTopCoins() {
  try {
    const res = await fetch(`${API}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${TOP_COINS_COUNT}&page=1&sparkline=true&price_change_percentage=24h,7d`);
    allCoins = await res.json();
    renderCoinTable(allCoins);
    renderMarketsTable(allCoins);
    document.getElementById('marketsCount').textContent = `${allCoins.length} cryptocurrencies`;
    updatePortfolioValues();
  } catch (e) { console.warn('Top coins failed', e); }
}

function renderCoinTable(coins) {
  const tbody = document.getElementById('coinTableBody');
  tbody.innerHTML = coins.slice(0, 25).map((c, i) => {
    const ch24 = c.price_change_percentage_24h;
    const ch7d = c.price_change_percentage_7d_in_currency;
    return `<tr onclick="openCoinModal('${c.id}')">
      <td class="rank-num">${c.market_cap_rank}</td>
      <td>
        <div class="coin-cell">
          <img src="${c.image}" alt="${c.name}" onerror="this.style.display='none'" width="28" height="28" style="border-radius:50%"/>
          <div>
            <div class="coin-cell-name">${c.name}</div>
            <div class="coin-cell-sym">${c.symbol}</div>
          </div>
        </div>
      </td>
      <td class="price-mono">${formatPrice(c.current_price)}</td>
      <td class="${ch24 >= 0 ? 'up' : 'down'}">${ch24 >= 0 ? '+' : ''}${ch24?.toFixed(2)}%</td>
      <td class="${ch7d >= 0 ? 'up' : 'down'}">${ch7d >= 0 ? '+' : ''}${ch7d?.toFixed(2)}%</td>
      <td class="price-mono">${formatLarge(c.market_cap)}</td>
      <td class="price-mono">${formatLarge(c.total_volume)}</td>
      <td class="sparkline-cell">
        <canvas id="tbl-spark-${c.id}" width="100" height="36"></canvas>
      </td>
    </tr>`;
  }).join('');

  // Draw sparklines after render
  requestAnimationFrame(() => {
    coins.slice(0, 25).forEach(c => {
      if (c.sparkline_in_7d?.price) {
        const ch = c.price_change_percentage_7d_in_currency;
        drawSparkline(`tbl-spark-${c.id}`, c.sparkline_in_7d.price, ch >= 0 ? '#22c55e' : '#ef4444', 100, 36);
      }
    });
  });
}

function renderMarketsTable(coins) {
  const tbody = document.getElementById('marketsTableBody');
  tbody.innerHTML = coins.map(c => {
    const ch24 = c.price_change_percentage_24h;
    const ch7d = c.price_change_percentage_7d_in_currency;
    const athChange = c.ath_change_percentage;
    return `<tr onclick="openCoinModal('${c.id}')">
      <td class="rank-num">${c.market_cap_rank}</td>
      <td>
        <div class="coin-cell">
          <img src="${c.image}" alt="${c.name}" onerror="this.style.display='none'" width="28" height="28" style="border-radius:50%"/>
          <div>
            <div class="coin-cell-name">${c.name}</div>
            <div class="coin-cell-sym">${c.symbol}</div>
          </div>
        </div>
      </td>
      <td class="price-mono">${formatPrice(c.current_price)}</td>
      <td class="${ch24 >= 0 ? 'up' : 'down'}">${ch24 >= 0 ? '+' : ''}${ch24?.toFixed(2)}%</td>
      <td class="${ch7d >= 0 ? 'up' : 'down'}">${ch7d >= 0 ? '+' : ''}${ch7d?.toFixed(2)}%</td>
      <td class="price-mono">${formatLarge(c.market_cap)}</td>
      <td class="price-mono">${formatPrice(c.ath)}</td>
      <td class="${athChange >= 0 ? 'up' : 'down'}">${athChange >= 0 ? '+' : ''}${athChange?.toFixed(1)}%</td>
    </tr>`;
  }).join('');
}

/* ─────────────────────────────
   PRICE CHART
───────────────────────────── */
async function loadPriceChart(coinId, days) {
  currentChartCoin = coinId;
  currentChartDays = days;

  try {
    const coin = allCoins.find(c => c.id === coinId);
    if (coin) {
      document.getElementById('chartCoinName').textContent = coin.name;
      document.getElementById('chartCoinPrice').textContent = formatPrice(coin.current_price);
    }

    const res = await fetch(`${API}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`);
    const data = await res.json();
    const prices = data.prices;

    const labels = prices.map(p => {
      const d = new Date(p[0]);
      return days <= 1 ? d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : d.toLocaleDateString([], {month:'short',day:'numeric'});
    });
    const values = prices.map(p => p[1]);

    const isUp = values[values.length - 1] >= values[0];
    const color = isUp ? '#22c55e' : '#ef4444';
    const gradColor = isUp ? 'rgba(34,197,94,' : 'rgba(239,68,68,';

    const ctx = document.getElementById('priceChart').getContext('2d');

    if (priceChart) priceChart.destroy();

    const gradient = ctx.createLinearGradient(0, 0, 0, 260);
    gradient.addColorStop(0, gradColor + '0.3)');
    gradient.addColorStop(1, gradColor + '0)');

    // Sample data for performance
    const step = Math.max(1, Math.floor(labels.length / 100));
    const sampledLabels = labels.filter((_, i) => i % step === 0);
    const sampledValues = values.filter((_, i) => i % step === 0);

    priceChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: sampledLabels,
        datasets: [{
          data: sampledValues,
          borderColor: color,
          borderWidth: 2,
          fill: true,
          backgroundColor: gradient,
          pointRadius: 0,
          tension: 0.3,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(8,8,15,0.9)',
            borderColor: 'rgba(255,255,255,0.1)',
            borderWidth: 1,
            titleColor: 'rgba(240,240,255,0.6)',
            bodyColor: '#f0f0ff',
            bodyFont: { family: 'Space Mono', size: 12 },
            callbacks: {
              label: ctx => ' $' + ctx.parsed.y.toLocaleString(undefined, {minimumFractionDigits:2,maximumFractionDigits:2})
            }
          }
        },
        scales: {
          x: {
            ticks: { color: 'rgba(240,240,255,0.4)', font: { size: 10 }, maxTicksLimit: 8 },
            grid: { color: 'rgba(255,255,255,0.04)' },
            border: { display: false }
          },
          y: {
            ticks: { color: 'rgba(240,240,255,0.4)', font: { family: 'Space Mono', size: 10 }, callback: v => '$' + formatLarge(v) },
            grid: { color: 'rgba(255,255,255,0.04)' },
            border: { display: false },
            position: 'right'
          }
        }
      }
    });
  } catch (e) {
    console.warn('Chart API failed, rendering mock data');
    renderMockPriceChart(coinId, days);
  }
}

function renderMockPriceChart(coinId, days) {
  const MOCK_PRICES_MAP = {
    bitcoin: 84200, ethereum: 2045, solana: 142, binancecoin: 580,
  };
  const basePrice = MOCK_PRICES_MAP[coinId] || 100;
  const points = days <= 1 ? 48 : days <= 7 ? 56 : days <= 30 ? 60 : 90;
  const now = Date.now();
  const interval = (days * 24 * 3600 * 1000) / points;

  let price = basePrice * (0.92 + Math.random() * 0.06);
  const values = [];
  for (let i = 0; i < points; i++) {
    price = price * (1 + (Math.random() - 0.485) * 0.02);
    values.push(parseFloat(price.toFixed(2)));
  }
  values[values.length - 1] = basePrice;

  const labels = Array.from({length: points}, (_, i) => {
    const d = new Date(now - (points - i) * interval);
    return days <= 1
      ? d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})
      : d.toLocaleDateString([], {month:'short', day:'numeric'});
  });

  const isUp = values[values.length-1] >= values[0];
  const color = isUp ? '#22c55e' : '#ef4444';
  const gradColor = isUp ? 'rgba(34,197,94,' : 'rgba(239,68,68,';

  const ctx = document.getElementById('priceChart');
  if (!ctx) return;
  const context = ctx.getContext('2d');
  const grad = context.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, gradColor + '0.3)');
  grad.addColorStop(1, gradColor + '0)');

  if (priceChart) { priceChart.destroy(); priceChart = null; }

  priceChart = new Chart(context, {
    type: 'line',
    data: { labels, datasets: [{ data: values, borderColor: color, borderWidth: 2, fill: true, backgroundColor: grad, pointRadius: 0, tension: 0.4 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(8,8,15,0.9)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1,
          titleColor: 'rgba(240,240,255,0.6)', bodyColor: '#f0f0ff',
          bodyFont: { family: 'Space Mono', size: 12 },
          callbacks: { label: c => ' $' + c.parsed.y.toLocaleString(undefined, {minimumFractionDigits:2,maximumFractionDigits:2}) }
        }
      },
      scales: {
        x: { ticks: { color:'rgba(240,240,255,0.4)', font:{size:10}, maxTicksLimit:8 }, grid:{color:'rgba(255,255,255,0.04)'}, border:{display:false} },
        y: { ticks: { color:'rgba(240,240,255,0.4)', font:{family:'Space Mono',size:10}, callback: v=>'$'+formatLarge(v) }, grid:{color:'rgba(255,255,255,0.04)'}, border:{display:false}, position:'right' }
      }
    }
  });
}

function setChartDays(days, btn) {
  document.querySelectorAll('.chart-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  loadPriceChart(currentChartCoin, days);
}

/* ─────────────────────────────
   TRENDING
───────────────────────────── */
async function loadTrending() {
  try {
    const res = await fetch(`${API}/search/trending`);
    const data = await res.json();
    const coins = data.coins.slice(0, 7);
    document.getElementById('trendingList').innerHTML = coins.map((item, i) => {
      const c = item.item;
      return `<div class="trending-item" onclick="openCoinModal('${c.id}')">
        <span class="trending-rank">#${i+1}</span>
        <img class="trending-img" src="${c.thumb}" alt="${c.name}" onerror="this.style.display='none'"/>
        <div class="trending-info">
          <div class="trending-name">${c.name}</div>
          <div class="trending-symbol">${c.symbol}</div>
        </div>
        <span class="trending-score">
          <svg width="11" height="13" viewBox="0 0 24 24" fill="#f97316" stroke="none" style="vertical-align:middle;margin-right:3px"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg><span style="color:var(--muted);font-size:0.75rem">${c.score + 1}</span>
        </span>
      </div>`;
    }).join('');
  } catch (e) { console.warn('Trending failed', e); }
}

/* ─────────────────────────────
   SPARKLINES
───────────────────────────── */
function drawSparkline(canvasId, prices, color, w = null, h = null) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  // Destroy existing
  if (sparklineCharts[canvasId]) {
    sparklineCharts[canvasId].destroy();
    delete sparklineCharts[canvasId];
  }

  const step = Math.max(1, Math.floor(prices.length / 30));
  const sampled = prices.filter((_, i) => i % step === 0);

  const chart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: sampled.map((_, i) => i),
      datasets: [{
        data: sampled,
        borderColor: color,
        borderWidth: 1.5,
        fill: false,
        pointRadius: 0,
        tension: 0.3,
      }]
    },
    options: {
      responsive: false,
      animation: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: { display: false },
        y: { display: false }
      }
    }
  });

  sparklineCharts[canvasId] = chart;
}

/* ─────────────────────────────
   COIN MODAL
───────────────────────────── */
async function openCoinModal(coinId) {
  const overlay = document.getElementById('modalOverlay');
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  document.getElementById('modalContent').innerHTML = `
    <div class="skeleton" style="height:48px;margin-bottom:20px"></div>
    <div class="skeleton" style="height:40px;margin-bottom:16px"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
      ${Array(4).fill('<div class="skeleton" style="height:60px"></div>').join('')}
    </div>`;

  try {
    const res = await fetch(`${API}/coins/${coinId}?localization=false&tickers=false&community_data=false&developer_data=false`);
    const coin = await res.json();
    const price = coin.market_data.current_price.usd;
    const ch24 = coin.market_data.price_change_percentage_24h;
    const ch7d = coin.market_data.price_change_percentage_7d;
    const ch30d = coin.market_data.price_change_percentage_30d;

    document.getElementById('modalContent').innerHTML = `
      <div class="modal-coin-header">
        <img class="modal-coin-img" src="${coin.image.large}" alt="${coin.name}"/>
        <div>
          <div class="modal-coin-name">${coin.name}</div>
          <div class="modal-coin-sym">${coin.symbol.toUpperCase()} · Rank #${coin.market_cap_rank}</div>
        </div>
      </div>
      <div class="modal-coin-price">${formatPrice(price)}</div>
      <div class="modal-stats">
        <div class="modal-stat">
          <div class="modal-stat-label">24h Change</div>
          <div class="modal-stat-val ${ch24 >= 0 ? 'up' : 'down'}">${ch24 >= 0 ? '+' : ''}${ch24?.toFixed(2)}%</div>
        </div>
        <div class="modal-stat">
          <div class="modal-stat-label">7d Change</div>
          <div class="modal-stat-val ${ch7d >= 0 ? 'up' : 'down'}">${ch7d >= 0 ? '+' : ''}${ch7d?.toFixed(2)}%</div>
        </div>
        <div class="modal-stat">
          <div class="modal-stat-label">Market Cap</div>
          <div class="modal-stat-val">${formatLarge(coin.market_data.market_cap.usd)}</div>
        </div>
        <div class="modal-stat">
          <div class="modal-stat-label">24h Volume</div>
          <div class="modal-stat-val">${formatLarge(coin.market_data.total_volume.usd)}</div>
        </div>
        <div class="modal-stat">
          <div class="modal-stat-label">All-Time High</div>
          <div class="modal-stat-val">${formatPrice(coin.market_data.ath.usd)}</div>
        </div>
        <div class="modal-stat">
          <div class="modal-stat-label">Circulating Supply</div>
          <div class="modal-stat-val">${formatLarge(coin.market_data.circulating_supply)}</div>
        </div>
      </div>
      ${coin.description?.en ? `<p style="font-size:0.82rem;color:var(--muted);line-height:1.6;margin-top:12px">${coin.description.en.split('. ').slice(0,3).join('. ')}.</p>` : ''}
      <button class="modal-btn-chart" onclick="closeCoinModal();switchTab('dashboard');loadPriceChart('${coinId}',1)">
        View Full Chart →
      </button>`;
  } catch (e) {
    document.getElementById('modalContent').innerHTML = '<p style="color:var(--muted);text-align:center;padding:20px">Failed to load data.</p>';
  }
}

function closeCoinModal() {
  document.getElementById('modalOverlay').classList.remove('open');
  document.body.style.overflow = '';
}

function closeModal(e) {
  if (e.target === document.getElementById('modalOverlay')) closeCoinModal();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCoinModal(); });

/* ─────────────────────────────
   SEARCH
───────────────────────────── */
function searchCoins(query) {
  if (!query.trim()) {
    renderCoinTable(allCoins);
    return;
  }
  const q = query.toLowerCase();
  const filtered = allCoins.filter(c =>
    c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)
  );
  renderCoinTable(filtered);

  // Switch to dashboard tab if not already
  if (!document.getElementById('tab-dashboard').classList.contains('active')) {
    switchTab('dashboard');
  }
}

/* ─────────────────────────────
   SORT TABLE
───────────────────────────── */
function sortTable() {
  const val = document.getElementById('sortSelect').value;
  let sorted = [...allCoins];
  if (val === 'price_change') sorted.sort((a,b) => b.price_change_percentage_24h - a.price_change_percentage_24h);
  else if (val === 'volume') sorted.sort((a,b) => b.total_volume - a.total_volume);
  else sorted.sort((a,b) => b.market_cap - a.market_cap);
  renderCoinTable(sorted);
}

/* ─────────────────────────────
   PORTFOLIO
───────────────────────────── */
async function addHolding() {
  const coinId = document.getElementById('portfolioCoin').value.trim().toLowerCase();
  const amount = parseFloat(document.getElementById('portfolioAmount').value);
  const buyPrice = parseFloat(document.getElementById('portfolioBuyPrice').value);

  if (!coinId || isNaN(amount) || isNaN(buyPrice)) {
    alert('Please fill in all fields');
    return;
  }

  // Verify coin exists
  const coin = allCoins.find(c => c.id === coinId || c.symbol === coinId);
  if (!coin) {
    alert('Coin not found. Try using the coin ID (e.g. "bitcoin", "ethereum", "solana")');
    return;
  }

  portfolio.push({ id: coin.id, name: coin.name, symbol: coin.symbol, image: coin.image, amount, buyPrice });
  localStorage.setItem('cvPortfolio', JSON.stringify(portfolio));

  document.getElementById('portfolioCoin').value = '';
  document.getElementById('portfolioAmount').value = '';
  document.getElementById('portfolioBuyPrice').value = '';

  renderPortfolioTable();
  updatePortfolioValues();
}

function removeHolding(index) {
  portfolio.splice(index, 1);
  localStorage.setItem('cvPortfolio', JSON.stringify(portfolio));
  renderPortfolioTable();
  updatePortfolioValues();
}

function renderPortfolioTable() {
  const tbody = document.getElementById('portfolioTableBody');
  if (portfolio.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-row">No holdings yet. Add your first coin above.</td></tr>';
    return;
  }
  tbody.innerHTML = portfolio.map((h, i) => {
    const coin = allCoins.find(c => c.id === h.id);
    const currentPrice = coin?.current_price || 0;
    const value = currentPrice * h.amount;
    const invested = h.buyPrice * h.amount;
    const pnl = value - invested;
    return `<tr>
      <td>
        <div class="coin-cell">
          <img src="${h.image}" width="28" height="28" style="border-radius:50%" onerror="this.style.display='none'"/>
          <div>
            <div class="coin-cell-name">${h.name}</div>
            <div class="coin-cell-sym">${h.symbol}</div>
          </div>
        </div>
      </td>
      <td class="price-mono">${h.amount}</td>
      <td class="price-mono">${formatPrice(h.buyPrice)}</td>
      <td class="price-mono">${currentPrice ? formatPrice(currentPrice) : '—'}</td>
      <td class="price-mono">${currentPrice ? formatPrice(value) : '—'}</td>
      <td class="price-mono ${pnl >= 0 ? 'up' : 'down'}">${pnl >= 0 ? '+' : ''}${formatPrice(pnl)}</td>
      <td><button onclick="removeHolding(${i})" style="background:rgba(239,68,68,0.15);border:none;border-radius:6px;color:#ef4444;cursor:pointer;padding:4px 10px;font-size:0.75rem">✕</button></td>
    </tr>`;
  }).join('');
}

function updatePortfolioValues() {
  if (portfolio.length === 0) return;
  let totalVal = 0, totalInvested = 0;
  portfolio.forEach(h => {
    const coin = allCoins.find(c => c.id === h.id);
    totalVal += (coin?.current_price || 0) * h.amount;
    totalInvested += h.buyPrice * h.amount;
  });
  const pnl = totalVal - totalInvested;
  const ret = totalInvested > 0 ? ((pnl / totalInvested) * 100) : 0;

  document.getElementById('portTotalVal').textContent = formatPrice(totalVal);
  document.getElementById('portTotalInvested').textContent = formatPrice(totalInvested);
  const pnlEl = document.getElementById('portPnl');
  pnlEl.textContent = (pnl >= 0 ? '+' : '') + formatPrice(pnl);
  pnlEl.className = 'port-stat-val ' + (pnl >= 0 ? 'up' : 'down');
  const retEl = document.getElementById('portReturn');
  retEl.textContent = (ret >= 0 ? '+' : '') + ret.toFixed(2) + '%';
  retEl.className = 'port-stat-val ' + (ret >= 0 ? 'up' : 'down');

  renderPortfolioTable();
}

/* ─────────────────────────────
   TABS
───────────────────────────── */
function switchTab(tabId, btn) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tabId}`).classList.add('active');
  document.querySelector(`[data-tab="${tabId}"]`)?.classList.add('active');
}

/* ─────────────────────────────
   AUTO REFRESH (every 60s)
───────────────────────────── */
function startAutoRefresh() {
  setInterval(async () => {
    await loadTopCoins();
    await loadGlobalStats();
  }, 60000);
}

/* ─────────────────────────────
   FORMAT HELPERS
───────────────────────────── */
function formatPrice(n) {
  if (!n && n !== 0) return '—';
  if (n < 0.01) return '$' + n.toFixed(6);
  if (n < 1) return '$' + n.toFixed(4);
  return '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatLarge(n) {
  if (!n) return '—';
  if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(2) + 'K';
  return '$' + n.toFixed(2);
}

/* ─────────────────────────────
   START
───────────────────────────── */
init();
