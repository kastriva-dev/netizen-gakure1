import {
  Check, Coins, Fish, Gauge, MapPin, Navigation, ShoppingBag, Worm, X,
} from "lucide-react";
import type { MouseEvent } from "react";
import { FISH_DEFINITIONS } from "@/game/netizen/fishing";
import { GPS_PLACES, PLOTS, type GameCommand, type GameSnapshot } from "@/game/netizen/types";

const mapPoint = (x: number, z: number) => ({ x: (x + 70) / 140 * 360, y: (z + 70) / 140 * 360 });

export function GpsPanel({ state, command }: { state: GameSnapshot; command: (command: GameCommand) => void }) {
  const home = state.plot ? PLOTS.find((plot) => plot.id === state.plot) : null;
  const destinations = [
    ...(home ? [{ id: "home", name: "Rumah & Kebun", detail: `Kembali ke ${home.name}`, x: home.spawn[0], z: home.spawn[1] }] : []),
    ...GPS_PLACES,
  ];
  const player = mapPoint(state.player.x, state.player.z);
  const routePoints = state.navigation.path.map(([x, z]) => {
    const point = mapPoint(x, z);
    return `${point.x},${point.y}`;
  }).join(" ");
  const chooseMapPoint = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const sx = (event.clientX - rect.left) / rect.width * 360;
    const sy = (event.clientY - rect.top) / rect.height * 360;
    const x = Math.max(-65, Math.min(59.25, sx / 360 * 140 - 70));
    const z = Math.max(-65, Math.min(65, sy / 360 * 140 - 70));
    command({ type: "navigate", x, z, label: "Titik pilihan di peta" });
  };
  return (
    <section className="feature-modal screen-shade" data-testid="gps-screen">
      <div className="gps-panel glass-panel">
        <div className="feature-heading">
          <div><div className="eyebrow"><Navigation size={14} /> GPS WARGA</div><h1>Mau pergi ke mana?</h1><p>Pilih tempat atau klik titik pada peta. Warga akan berjalan otomatis tanpa menembus bangunan.</p></div>
          <button className="icon-button" onClick={() => command({ type: "close-gps" })} aria-label="Tutup GPS"><X size={19} /></button>
        </div>
        <div className="gps-layout">
          <div className="gps-map-wrap">
            <svg className="gps-map" viewBox="0 0 360 360" onClick={chooseMapPoint} role="img" aria-label="Peta GPS Kota Gakure; klik untuk memilih tujuan">
              <rect width="360" height="360" rx="16" fill="#91aa78" />
              <path d="M 337 0 C 326 80 348 140 334 210 C 324 270 346 310 338 360 L 360 360 L 360 0 Z" fill="#58a9aa" />
              <path d="M 342 0 C 331 80 353 140 339 210 C 329 270 351 310 343 360" fill="none" stroke="#b9e4d7" strokeWidth="2" opacity=".65" />
              <g stroke="#d9d1b5" strokeWidth="22">
                <line x1="0" y1="180" x2="360" y2="180" /><line x1="180" y1="0" x2="180" y2="360" />
                <line x1="0" y1="282.9" x2="360" y2="282.9" /><line x1="0" y1="77.1" x2="360" y2="77.1" />
                <line x1="303.4" y1="0" x2="303.4" y2="360" /><line x1="56.6" y1="0" x2="56.6" y2="360" />
              </g>
              <g stroke="#50635a" strokeWidth="14">
                <line x1="0" y1="180" x2="360" y2="180" /><line x1="180" y1="0" x2="180" y2="360" />
                <line x1="0" y1="282.9" x2="360" y2="282.9" /><line x1="0" y1="77.1" x2="360" y2="77.1" />
                <line x1="303.4" y1="0" x2="303.4" y2="360" /><line x1="56.6" y1="0" x2="56.6" y2="360" />
              </g>
              <g fill="#d8c99e" stroke="#71806b" strokeWidth="2" opacity=".9">
                <rect x="238" y="198" width="39" height="25" rx="3" /><rect x="96" y="177" width="35" height="22" rx="3" />
                <rect x="188" y="104" width="35" height="25" rx="3" /><rect x="288" y="199" width="22" height="22" rx="3" />
              </g>
              {routePoints && <polyline points={routePoints} fill="none" stroke="#ffe074" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="8 6" />}
              {destinations.map((destination) => {
                const point = mapPoint(destination.x, destination.z);
                return <g key={destination.id} transform={`translate(${point.x} ${point.y})`} pointerEvents="none"><circle r="8" fill={destination.id.includes("fishing") ? "#3b8d88" : "#f2c65b"} stroke="#163f35" strokeWidth="2" /><circle r="2.5" fill="#fff8df" /></g>;
              })}
              <g transform={`translate(${player.x} ${player.y}) rotate(${state.player.heading * 180 / Math.PI})`} pointerEvents="none">
                <circle r="13" fill="#fff7d8" opacity=".85" /><path d="M 0 -11 L 8 9 L 0 5 L -8 9 Z" fill="#163f35" stroke="#f4c957" strokeWidth="2" />
              </g>
            </svg>
            <div className="gps-map-legend"><span><i className="gps-player-dot" /> Posisimu</span><span><i className="gps-destination-dot" /> Tujuan</span><span className="gps-map-hint">Klik peta untuk tujuan bebas</span></div>
          </div>
          <div className="gps-destinations">
            <div className="destination-heading">TUJUAN CEPAT <span>{destinations.length} lokasi</span></div>
            {destinations.map((destination) => (
              <button key={destination.id} className="destination-button" data-testid={`nav-${destination.id}`} onClick={() => command({ type: "navigate", x: destination.x, z: destination.z, label: destination.name })}>
                <span className="destination-icon">{destination.id.includes("fishing") ? <Fish size={18} /> : destination.id === "home" ? <MapPin size={18} /> : <Navigation size={18} />}</span>
                <span><strong>{destination.name}</strong><small>{destination.detail}</small></span><Navigation size={15} className="destination-arrow" />
              </button>
            ))}
          </div>
        </div>
        <div className="gps-footer"><span><kbd>G</kbd> buka/tutup GPS</span><span><kbd>WASD</kbd> membatalkan jalan otomatis</span></div>
      </div>
    </section>
  );
}

export function FishingShop({ state, command }: { state: GameSnapshot; command: (command: GameCommand) => void }) {
  const fishing = state.fishing;
  const inventoryValue = FISH_DEFINITIONS.reduce((sum, fish) => sum + (fishing.fish[fish.id] ?? 0) * fish.value, 0);
  return (
    <section className="feature-modal screen-shade" data-testid="fishing-shop">
      <div className="shop-panel glass-panel">
        <div className="feature-heading">
          <div><div className="eyebrow"><Fish size={14} /> TOKO PINGGIR SUNGAI</div><h1>Pancing Bahagia</h1><p>“Umpan yang baik, cerita yang lebih baik.”</p></div>
          <button className="icon-button" onClick={() => command({ type: "close-shop" })} aria-label="Tutup toko"><X size={19} /></button>
        </div>
        <div className="shop-wallet"><span>Koinmu</span><strong><Coins size={18} /> {state.coins.toLocaleString("id-ID")}</strong></div>
        <div className="shop-layout">
          <div>
            <div className="shop-section-title">PERLENGKAPAN MEMANCING</div>
            <div className="shop-item">
              <span className="shop-item-icon rod-icon"><Fish size={25} /></span>
              <div><strong>Pancing Bambu</strong><small>Alat permanen untuk semua level.</small><span className="item-owned">{fishing.rod && <><Check size={12} /> Dimiliki</>}</span></div>
              <button data-testid="buy-rod" disabled={fishing.rod} onClick={() => command({ type: "shop-buy", item: "rod" })}>{fishing.rod ? "Terbeli" : "350 koin"}</button>
            </div>
            <div className="shop-item">
              <span className="shop-item-icon bait-icon"><Worm size={25} /></span>
              <div><strong>Umpan Cacing ×5</strong><small>Satu umpan dipakai setiap lemparan.</small><span className="item-stock">Stokmu: {fishing.bait}</span></div>
              <button data-testid="buy-bait" onClick={() => command({ type: "shop-buy", item: "bait" })}>50 koin</button>
            </div>
            <div className="fishing-level-card"><Gauge size={22} /><div><span>LEVEL MEMANCING {fishing.level}</span><div className="xp-track"><i style={{ width: `${Math.min(100, fishing.xp / fishing.nextXp * 100)}%` }} /></div><small>{fishing.xp} / {fishing.nextXp} XP · Zona timing membaik seiring level</small></div></div>
          </div>
          <div className="fish-bag">
            <div className="shop-section-title"><ShoppingBag size={13} /> TAS IKAN <span>{fishing.fishCount}</span></div>
            <div className="fish-list">
              {FISH_DEFINITIONS.map((fish) => <div className="fish-row" key={fish.id}><span className="fish-swatch" style={{ background: fish.color }}><Fish size={17} /></span><span><strong>{fish.name}</strong><small>{fish.value} koin / ekor</small></span><b>×{fishing.fish[fish.id] ?? 0}</b></div>)}
            </div>
            <button className="sell-fish-button" data-testid="sell-fish" disabled={fishing.fishCount === 0} onClick={() => command({ type: "shop-sell" })}>Jual semua ikan <strong>{inventoryValue.toLocaleString("id-ID")} koin</strong></button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FishingHud({ state, command }: { state: GameSnapshot; command: (command: GameCommand) => void }) {
  const fishing = state.fishing;
  if (!fishing.active) return null;
  return (
    <div className={`fishing-hud fishing-${fishing.stage}`} data-testid="fishing-hud">
      <div className="fishing-hud-title"><span><Fish size={18} /> MEMANCING · LEVEL {fishing.level}</span><b>Umpan {fishing.bait}</b></div>
      <p>{fishing.message}</p>
      {fishing.stage === "reeling" && <div className="timing-meter"><span className="timing-target" style={{ left: `${(fishing.target - fishing.window / 2) * 100}%`, width: `${fishing.window * 100}%` }} /><i className="timing-marker" style={{ left: `${fishing.marker * 100}%` }} /></div>}
      {fishing.stage === "waiting" && <div className="waiting-wave"><i /><i /><i /></div>}
      <button className="fishing-action-button" data-testid="fishing-action" onClick={() => command({ type: "interact" })}><kbd>E</kbd>{fishing.stage === "bite" ? "TARIK SEKARANG!" : fishing.stage === "reeling" ? "Kunci di zona hijau" : "Menunggu sambaran…"}</button>
      <small className="fishing-cancel">Esc untuk membatalkan</small>
    </div>
  );
}
