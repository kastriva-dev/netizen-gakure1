import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft, Check, ChevronRight, Clock3, Coins, Fish, Footprints, Gamepad2, Home as HomeIcon,
  Leaf, MapPin, MousePointer2, Navigation, Pause, Play, RotateCcw, Sparkles, Sprout, Volume2, VolumeX, X,
} from "lucide-react";
import { startGame, stopGame } from "@/game/boot";
import { sendGameCommand, STATE_EVENT } from "@/game/netizen/game";
import { AVATARS, INITIAL_SNAPSHOT, LANDMARKS, PLOTS, type GameCommand, type GameSnapshot, type PlotId } from "@/game/netizen/types";
import { FishingHud, FishingShop, GpsPanel } from "./FishingGps";

function formatTime(minutes: number): string {
  const value = Math.floor(minutes) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}.${String(value % 60).padStart(2, "0")}`;
}

function AvatarPicker({ current, onSelect }: { current: number; onSelect: (index: number) => void }) {
  return (
    <div className="avatar-grid">
      {AVATARS.map((avatar, index) => (
        <button
          className={`avatar-option ${current === index ? "selected" : ""}`}
          key={avatar.id}
          onClick={() => onSelect(index)}
          data-testid={`avatar-${index}`}
          aria-pressed={current === index}
        >
          <span className="avatar-portrait" style={{ "--shirt": avatar.shirt, "--skin": avatar.skin, "--hair": avatar.hair } as CSSProperties}>
            <span className="portrait-hair" />
            <span className="portrait-head" />
            <span className="portrait-body" />
            {current === index && <span className="avatar-check"><Check size={12} strokeWidth={3} /></span>}
          </span>
          <span className="avatar-copy"><strong>{avatar.name}</strong><small>{avatar.role}</small></span>
        </button>
      ))}
    </div>
  );
}

function IconButton({ children, label, onClick, testId }: { children: ReactNode; label: string; onClick: () => void; testId?: string }) {
  return <button className="icon-button" aria-label={label} title={label} onClick={onClick} data-testid={testId}>{children}</button>;
}

function MiniMap({ state, onGps }: { state: GameSnapshot; onGps: () => void }) {
  const point = (x: number, z: number) => ({ x: (x + 70) / 140 * 180, y: (z + 70) / 140 * 180 });
  const player = point(state.player.x, state.player.z);
  const home = state.plot ? PLOTS.find((plot) => plot.id === state.plot)! : null;
  const homePoint = home ? point(home.home[0], home.home[1]) : null;
  const routePoints = state.navigation.path.map(([x, z]) => {
    const p = point(x, z);
    return `${p.x},${p.y}`;
  }).join(" ");
  return (
    <div className="minimap-shell">
      <div className="minimap-heading"><span><MapPin size={12} /> PETA WARGA</span><b>N</b></div>
      <svg className="minimap" viewBox="0 0 180 180" role="img" aria-label="Peta kecil Kota Gakure">
        <rect width="180" height="180" rx="12" fill="#8da775" />
        <rect x="166" y="0" width="14" height="180" fill="#58a9aa" />
        <path d="M 172 0 C 166 45 178 90 170 135 C 167 151 174 166 171 180" fill="none" stroke="#b9e4d7" strokeWidth="1.2" opacity=".8" />
        <g stroke="#d7d0b5" strokeWidth="10">
          <line x1="0" y1="90" x2="180" y2="90" /><line x1="90" y1="0" x2="90" y2="180" />
          <line x1="0" y1="141.4" x2="180" y2="141.4" /><line x1="0" y1="38.6" x2="180" y2="38.6" />
          <line x1="151.7" y1="0" x2="151.7" y2="180" /><line x1="28.3" y1="0" x2="28.3" y2="180" />
        </g>
        <g stroke="#52665e" strokeWidth="6">
          <line x1="0" y1="90" x2="180" y2="90" /><line x1="90" y1="0" x2="90" y2="180" />
          <line x1="0" y1="141.4" x2="180" y2="141.4" /><line x1="0" y1="38.6" x2="180" y2="38.6" />
          <line x1="151.7" y1="0" x2="151.7" y2="180" /><line x1="28.3" y1="0" x2="28.3" y2="180" />
        </g>
        {routePoints && <polyline points={routePoints} fill="none" stroke="#ffe074" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="5 3" />}
        {LANDMARKS.map((landmark) => {
          const p = point(landmark.x, landmark.z);
          return <circle key={landmark.id} cx={p.x} cy={p.y} r="3.4" fill={state.discovered.includes(landmark.id) ? "#f2cf63" : "#f6edce"} stroke="#31584b" strokeWidth="1.4" />;
        })}
        {homePoint && <g transform={`translate(${homePoint.x} ${homePoint.y})`}><rect x="-4" y="-4" width="8" height="8" rx="2" fill="#f1bc4f" stroke="#173e34" strokeWidth="1.5" /></g>}
        <g transform={`translate(${player.x} ${player.y}) rotate(${state.player.heading * 180 / Math.PI})`}>
          <circle r="6" fill="#fff8dc" opacity=".75" />
          <path d="M 0 -6 L 4.5 5 L 0 3 L -4.5 5 Z" fill="#153f35" stroke="#f7d369" strokeWidth="1" />
        </g>
      </svg>
      <div className="map-legend"><span><i className="legend-home" /> Rumah</span><span><i className="legend-place" /> Landmark</span></div>
      <button className="minimap-gps-button" onClick={onGps}><Navigation size={12} /> GPS · Pilih tujuan</button>
    </div>
  );
}

export default function Home() {
  const [state, setState] = useState<GameSnapshot>(INITIAL_SNAPSHOT);

  useEffect(() => {
    const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
    if (!canvas) return;
    const onState = (event: Event) => setState((event as CustomEvent<GameSnapshot>).detail);
    window.addEventListener(STATE_EVENT, onState);
    startGame(canvas);
    return () => {
      stopGame();
      window.removeEventListener(STATE_EVENT, onState);
    };
  }, []);

  const command = useCallback(<T extends GameCommand>(value: T) => sendGameCommand(value), []);
  const inWorld = state.phase === "playing";
  const currentPlot = state.plot ? PLOTS.find((plot) => plot.id === state.plot) : null;

  return (
    <div id="game-root">
      <canvas id="game-canvas" aria-label="Dunia 3D Netizen Gakure" />
      <div id="ui-overlay">
        {state.phase === "title" && (
          <section className="title-screen screen-shade" data-testid="title-screen">
            <div className="top-ribbon"><span><span className="live-dot" /> DUNIA WARGA • PROTOTIPE 01</span><IconButton label={state.muted ? "Nyalakan suara" : "Matikan suara"} onClick={() => command({ type: "mute" })}>{state.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</IconButton></div>
            <div className="title-layout">
              <div className="hero-panel">
                <div className="eyebrow"><Leaf size={15} /> SELAMAT DATANG DI KOTA MASA DEPAN</div>
                <img className="game-logo" src={`${import.meta.env.BASE_URL}netizen-gakure-logo.png`} alt="Netizen Gakure — Dunia Milik Warga" />
                <p className="hero-description">Bangun kehidupanmu. Jelajahi kota yang hidup, pilih rumah, dan tumbuhkan hasil bumi dari kebun sendiri.</p>
                <div className="hero-actions">
                  <button className="primary-button" onClick={() => command({ type: "open-plots" })} data-testid="open-plots">Pilih lahan & mulai <ChevronRight size={20} /></button>
                  {state.hasSave && <button className="secondary-button" onClick={() => command({ type: "continue-save" })} data-testid="continue-save"><Play size={17} /> Lanjutkan kehidupan</button>}
                </div>
                <div className="quick-hint"><kbd>SPASI</kbd> Mulai cepat di Tepi Padang <span>•</span> Progres tersimpan di browser ini</div>
              </div>
              <aside className="customize-panel glass-panel">
                <div className="panel-kicker">SEBELUM MEMULAI</div>
                <h2>Pilih avatarmu</h2>
                <p>Setiap warga punya cerita. Gaya bisa diganti kapan saja dengan tombol <kbd>C</kbd>.</p>
                <AvatarPicker current={state.avatar} onSelect={(index) => command({ type: "avatar", index })} />
                <div className="feature-strip"><span><HomeIcon size={15} /> Rumah</span><span><Sprout size={15} /> Kebun</span><span><MapPin size={15} /> Kota</span></div>
              </aside>
            </div>
            <div className="title-footer"><span>NETIZEN GAKURE</span><span>WASD untuk berjalan · Seret mouse untuk kamera</span></div>
          </section>
        )}

        {state.phase === "plot" && (
          <section className="plot-screen screen-shade" data-testid="plot-screen">
            <div className="plot-header">
              <button className="back-button" onClick={() => command({ type: "title" })}><ArrowLeft size={18} /> Beranda</button>
              <div><div className="eyebrow">LANGKAH PERTAMA</div><h1>Di mana ceritamu dimulai?</h1><p>Pilih satu lahan. Rumah dan 12 petak kebun sudah termasuk.</p></div>
              <div className="plot-number">01 <span>/ 01</span></div>
            </div>
            <div className="plot-grid">
              {PLOTS.map((plot, index) => (
                <button className={`plot-card plot-${plot.id}`} key={plot.id} onClick={() => command({ type: "select-plot", plot: plot.id })} data-testid={`plot-${plot.id}`}>
                  <div className="plot-art">
                    <span className="plot-index">0{index + 1}</span>
                    <span className="plot-tag"><Sparkles size={13} /> {plot.subtitle}</span>
                    <div className="house-illustration"><span className="illustration-roof" /><span className="illustration-house" /><span className="illustration-door" /><span className="illustration-tree">♣</span></div>
                  </div>
                  <div className="plot-card-copy"><div><h2>{plot.name}</h2><p>{plot.description}</p></div><span className="plot-select">Bangun di sini <ChevronRight size={18} /></span></div>
                </button>
              ))}
            </div>
            <div className="plot-shortcuts">Tekan <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> untuk memilih cepat</div>
          </section>
        )}

        {inWorld && (
          <>
            <header className="hud-top">
              <div className="brand-chip"><span className="mini-emblem">N</span><div><strong>NETIZEN GAKURE</strong><small><MapPin size={11} /> {state.location}</small></div></div>
              <div className="quest-chip">
                <div className="quest-title"><span>MISI WARGA BARU</span><b>{state.discovered.length}/3</b></div>
                <div className="quest-subtitle">{state.completed ? "Kota sudah kamu kenal. Saatnya membangun hidup!" : "Kenali tiga tempat penting di kota"}</div>
                <div className="landmark-list">{LANDMARKS.map((landmark) => <span key={landmark.id} className={state.discovered.includes(landmark.id) ? "done" : ""}><i>{state.discovered.includes(landmark.id) && <Check size={10} />}</i>{landmark.name}</span>)}</div>
              </div>
              <div className="status-cluster">
                <div className="time-chip"><Clock3 size={16} /><div><strong>{formatTime(state.minutes)}</strong><small>HARI {state.day}</small></div></div>
                <div className="coin-chip"><Coins size={17} /><strong>{state.coins.toLocaleString("id-ID")}</strong></div>
                <IconButton label="Buka GPS" testId="gps-button" onClick={() => command({ type: "open-gps" })}><Navigation size={18} /></IconButton>
                <IconButton label={state.muted ? "Nyalakan suara" : "Matikan suara"} onClick={() => command({ type: "mute" })}>{state.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</IconButton>
                <IconButton label="Jeda" onClick={() => command({ type: "pause" })}><Pause size={18} /></IconButton>
              </div>
            </header>

            {state.toast && <div className="toast-message" role="status"><Leaf size={17} /> {state.toast}</div>}
            {state.navigation.active && <div className="navigation-status" data-testid="navigation-status"><span className="navigation-pulse"><Navigation size={17} /></span><div><small>JALAN OTOMATIS MENUJU</small><strong>{state.navigation.label}</strong></div><b>{Math.ceil(state.navigation.distance)} m</b><button onClick={() => command({ type: "cancel-navigation" })} aria-label="Batalkan GPS"><X size={15} /></button></div>}

            <div className="hud-bottom-left">
              <div className="resident-card">
                <div className="resident-avatar" style={{ background: AVATARS[state.avatar].shirt }}><span style={{ background: AVATARS[state.avatar].skin }} /></div>
                <div><small>WARGA 001</small><strong>{AVATARS[state.avatar].name}</strong><div className="energy-track"><span style={{ width: `${state.energy}%` }} /></div></div>
                <b>{Math.round(state.energy)}</b>
              </div>
              {(state.farmReady > 0 || state.farmGrowing > 0) && <div className="farm-status"><Sprout size={15} /><span>{state.farmReady > 0 ? `${state.farmReady} tanaman siap panen` : `${state.farmGrowing} tanaman sedang tumbuh`}</span></div>}
              {state.fishing.rod && <div className="farm-status fishing-inventory"><Fish size={15} /><span>Pancing Lv.{state.fishing.level} · {state.fishing.bait} umpan · {state.fishing.fishCount} ikan</span></div>}
              <div className="controls-hint"><span><kbd>WASD</kbd> Jalan</span><span><kbd>SHIFT</kbd> Lari</span><span><kbd>E</kbd> Aksi</span><span><kbd>G</kbd> GPS</span><span><MousePointer2 size={13} /> Kamera</span></div>
              <div className="touch-hint">Seret kiri untuk jalan • kanan untuk kamera</div>
            </div>

            {state.prompt && !state.fishing.active && !state.gpsOpen && !state.shopOpen && <button className={`interaction-prompt ${state.promptKey.startsWith("farm") ? "farm-action" : ""}`} onClick={() => command({ type: "interact" })} data-testid="interact-button"><kbd>E</kbd><span>{state.prompt}</span><ChevronRight size={18} /></button>}
            <FishingHud state={state} command={command} />
            <div className="hud-bottom-right"><MiniMap state={state} onGps={() => command({ type: "open-gps" })} /><div className="home-chip"><HomeIcon size={13} /> {currentPlot?.name ?? "Kota Gakure"} <span>•</span> <Sprout size={13} /> 12 petak</div></div>
          </>
        )}

        {state.phase === "playing" && state.gpsOpen && <GpsPanel state={state} command={command} />}
        {state.phase === "playing" && state.shopOpen && <FishingShop state={state} command={command} />}

        {state.phase === "paused" && (
          <section className="modal-screen screen-shade" data-testid="pause-screen">
            <div className="pause-panel glass-panel">
              <div className="pause-heading"><div><div className="eyebrow">PERMAINAN DIJEDA</div><h1>Hari milikmu,<br />atur ritmemu.</h1></div><button className="primary-button compact" onClick={() => command({ type: "resume" })} data-testid="resume-button"><Play size={18} /> Lanjut</button></div>
              <div className="pause-section-title"><span>GANTI AVATAR</span><small>Pilihan langsung terlihat di dunia</small></div>
              <AvatarPicker current={state.avatar} onSelect={(index) => command({ type: "avatar", index })} />
              <div className="settings-row">
                <button onClick={() => command({ type: "mute" })}>{state.muted ? <VolumeX size={17} /> : <Volume2 size={17} />} {state.muted ? "Suara mati" : "Suara aktif"}</button>
                <button onClick={() => command({ type: "quality" })}><Sparkles size={17} /> Kualitas: {state.quality === "high" ? "Tinggi" : "Ringan"}</button>
              </div>
              <div className="pause-footer"><button onClick={() => command({ type: "restart" })}><RotateCcw size={16} /> Pilih lahan lain</button><button onClick={() => command({ type: "title" })}><HomeIcon size={16} /> Simpan & beranda</button></div>
              <div className="keyboard-note"><Gamepad2 size={15} /> <kbd>ESC</kbd> lanjut · <kbd>C</kbd> avatar · <kbd>M</kbd> suara</div>
            </div>
          </section>
        )}

        {state.phase === "complete" && (
          <section className="modal-screen screen-shade" data-testid="complete-screen">
            <div className="complete-panel glass-panel">
              <div className="complete-icon"><Leaf size={38} /></div>
              <div className="eyebrow">MISI WARGA BARU SELESAI</div>
              <h1>Kota ini mulai<br />mengenalmu.</h1>
              <p>Pasar, Balai Warga, dan Taman Netizen sudah kamu kunjungi. Rumah dan kebunmu menanti bab berikutnya.</p>
              <div className="reward-row"><span><Coins size={20} /> Bonus penjelajahan</span><strong>+500</strong></div>
              <button className="primary-button" onClick={() => command({ type: "resume" })} data-testid="continue-exploring">Lanjut menjelajah <ChevronRight size={19} /></button>
              <button className="text-button" onClick={() => command({ type: "restart" })}><RotateCcw size={15} /> Mulai dari lahan lain</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
