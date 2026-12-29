'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { explain, judge } from '@/lib/breed/build';
import { byLength, type CuttingPlan, planCutting } from '@/lib/breed/cutting';
import { labOf } from '@/lib/breed/curvature';
import { toPdf, toSvg } from '@/lib/breed/drawing';
import { GardenScene } from '@/lib/breed/garden-scene';
import { cross, fromCode, GARDENS, mutate, randomShell, type Shell, toCode } from '@/lib/breed/genes';
import type { View } from '@/lib/breed/lath-mesh';
import { Mats, settled, STEPS } from '@/lib/breed/mat';
import type { RaiseRequest, RaiseResult } from '@/lib/breed/raise.worker';

import './breeder.css';

const RELATIVES = 8;
const PICTURE = { width: 300, height: 240 };
const FAVOURITES_KEY = 'breed-favourites';
/** Laths that gather into one foot like a basket: what a first visit starts with. */
const FIRST = 'BW5da7sT8merQvpZrHImbqUwowv6_6tEpe8hR';

type Favourite = { code: string; picture: string };
type Relative = { shell: Shell; mats: Mats; picture: string };
type Job = { slot: number; tries: number };

/** One for the page itself stays free; more than four gains little for eight relatives. */
const WORKERS = 4;

/** Tries for one place before a shell that only nearly works is shown. */
const MAX_TRIES = 12;

const readFavourites = (): Favourite[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? '[]');
    return Array.isArray(saved) ? (saved as Favourite[]).filter((f) => fromCode(f?.code) && f.picture?.startsWith('data:image/')) : [];
  } catch {
    return [];
  }
};

/** Families that "Surprise me" can choose from. */
const FAMILIES = ['Mats', 'Towers', 'Both'] as const;
type Family = (typeof FAMILIES)[number];

/** Distance and height to look from, so that both wide and tall shells fill the view. */
const viewOf = (mats: Mats): { distance: number; height: number } => {
  let far = 0;
  for (let k = 0; k < mats.position.length; k += 3) far = Math.max(far, Math.hypot(mats.position[k]!, mats.position[k + 1]!));
  far *= mats.size;
  const { height } = mats;
  return { distance: Math.max(far * 1.75 + 2, height * 1.75 + 4), height: Math.max(1, height * 0.42) };
};

export const Breeder: React.FC = () => {
  const viewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [relatives, setRelatives] = useState<(Relative | null)[]>(() => Array.from({ length: RELATIVES }, () => null));
  const [favourites, setFavourites] = useState<Favourite[]>([]);
  const [current, setCurrent] = useState<{ code: string; garden: number; tower: boolean; large: boolean } | null>(null);
  const [verdict, setVerdict] = useState('');
  const [family, setFamily] = useState<Family>('Both');
  const [wild, setWild] = useState(0.8);
  const [view, setView] = useState<View>('wood');
  const [copied, setCopied] = useState(false);
  const [drawings, setDrawings] = useState<{ plan: CuttingPlan; picture: string } | null>(null);

  /** Everything the animation loop needs; it runs outside React. */
  const live = useRef({
    parent: null as Shell | null,
    partner: null as Shell | null,
    mats: null as Mats | null,
    /** The last shell that was checked for building. */
    judged: null as Mats | null,
    /** What is being raised or waits for it, by request number. */
    jobs: new Map<number, Job>(),
    requests: 0,
    waiting: [] as RaiseRequest[],
    idle: [] as Worker[],
    onRaised: (_: RaiseResult): void => undefined,
    wild: 0.8,
    view: 'wood' as View,
    dirty: true,
    turn: -1.15,
    tilt: 0.2,
    distance: 18,
    height: 1,
    drifting: true
  });
  live.current.wild = wild;

  /** Gives waiting shells to workers that have nothing to do. */
  const feed = useCallback(() => {
    const { idle, waiting } = live.current;
    while (idle.length > 0 && waiting.length > 0) idle.pop()!.postMessage(waiting.shift());
  }, []);

  const propose = useCallback((slot: number, tries: number) => {
    const state = live.current;
    const { parent, partner, wild } = state;
    const child = partner ? cross(parent!, partner, Math.random) : parent!;
    // After several failures stay closer to the parent, which is known to work.
    const shell = mutate(child, tries > 5 ? 0.15 : partner ? wild * 0.3 : wild * (0.7 + (slot % 4) * 0.15), Math.random);
    state.jobs.set(++state.requests, { slot, tries });
    state.waiting.push({ id: state.requests, code: toCode(shell) });
    feed();
  }, [feed]);

  const breed = useCallback(() => {
    live.current.jobs.clear();
    live.current.waiting.length = 0;
    for (let slot = 0; slot < RELATIVES; slot++) propose(slot, 0);
    setRelatives(Array.from({ length: RELATIVES }, () => null));
  }, [propose]);

  /** Makes a shell the parent. `mats` is its finished simulation, if there is one. */
  const open = useCallback(
    (shell: Shell, { mats, remember = true, partner = null }: { mats?: Mats; remember?: boolean; partner?: Shell | null } = {}) => {
      const state = live.current;
      const code = toCode(shell);
      Object.assign(state, { parent: shell, partner, mats: mats ?? new Mats(shell), dirty: true });
      if (!mats) for (let n = 0; n < STEPS * 0.75; n++) state.mats!.step();
      Object.assign(state, viewOf(state.mats!));
      if (remember) window.history.pushState(null, '', `?shell=${code}`);
      setDrawings(null);
      setVerdict('Checking whether it can be built …');
      setCurrent({ code, garden: shell.garden, tower: shell.tower, large: shell.large });
      breed();
    },
    [breed]
  );

  /** Random shells until one can be bent. */
  const surprise = useCallback(
    (family: Family, garden?: number, large?: boolean) => {
      for (;;) {
        const tower = family === 'Towers' || (family === 'Both' && Math.random() < 0.5);
        const shell = randomShell(Math.random, garden, tower, large);
        const mats = new Mats(shell);
        while (mats.steps < STEPS) mats.step();
        mats.measure();
        if (mats.works && mats.height > 2.2) return open(shell, { mats });
      }
    },
    [open]
  );

  useEffect(() => {
    const state = live.current;
    const workers = Array.from({ length: Math.max(1, Math.min(WORKERS, navigator.hardwareConcurrency - 1)) }, () => {
      const worker = new Worker(new URL('../../lib/breed/raise.worker.ts', import.meta.url));
      worker.onmessage = ({ data }: MessageEvent<RaiseResult>) => {
        state.idle.push(worker);
        state.onRaised(data);
        feed();
      };
      return worker;
    });
    state.idle = [...workers];
    return () => workers.forEach((worker) => worker.terminate());
  }, [feed]);

  useEffect(() => {
    setFavourites(readFavourites());
    const fromAddress = () => fromCode(new URLSearchParams(window.location.search).get('shell'));
    open(fromAddress() ?? fromCode(FIRST)!, { remember: false });
    const onBack = () => open(fromAddress() ?? fromCode(FIRST)!, { remember: false });
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [open]);

  useEffect(() => {
    const [view, canvas] = [viewRef.current!, canvasRef.current!];
    const large = new GardenScene(canvas, true);
    const small = new GardenScene(document.createElement('canvas'), false);
    small.resize(PICTURE.width, PICTURE.height, 1);
    const state = live.current;
    const fit = new ResizeObserver(() => {
      large.resize(view.clientWidth, view.clientHeight, Math.min(window.devicePixelRatio, 2));
      state.dirty = true;
    });
    fit.observe(view);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) state.drifting = false;

    /** Answers for an earlier parent are no longer in the list and are ignored. */
    state.onRaised = ({ id, code, works, position }) => {
      const job = state.jobs.get(id);
      if (!job) return;
      state.jobs.delete(id);
      if (!works && job.tries < MAX_TRIES) return propose(job.slot, job.tries + 1);
      const shell = fromCode(code)!;
      const mats = settled(shell, position);
      small.show(mats, 'wood');
      const { distance, height } = viewOf(mats);
      small.look(-1.05, shell.tower ? 0.14 : 0.3, { distance: distance * (shell.tower ? 0.95 : 0.86), height });
      small.render();
      const picture = small.renderer.domElement.toDataURL('image/jpeg', 0.85);
      setRelatives((all) => all.map((relative, slot) => (slot === job.slot ? { shell, mats, picture } : relative)));
    };

    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { mats } = state;
      if (!mats) return;
      if (mats.steps < STEPS) {
        for (let n = 0; n < 3; n++) mats.step();
        mats.measure();
        state.dirty = true;
      }
      if (mats.steps >= STEPS && state.judged !== mats) {
        state.judged = mats;
        setVerdict(explain(judge(mats), mats.height));
      }
      if (state.drifting) state.turn += 0.0008;
      if (state.dirty) large.show(mats, state.view);
      if (state.dirty || state.drifting) {
        // On a tall, narrow screen the shell needs more distance to fit across.
        const distance = state.distance * Math.max(1, 1.25 / large.camera.aspect);
        large.look(state.turn, state.tilt, { distance, height: state.height });
        large.render();
      }
      state.dirty = false;
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      fit.disconnect();
      large.dispose();
      small.dispose();
    };
  }, [propose]);

  const pointers = useRef(new Map<number, [number, number]>());
  const onPointerMove = (e: React.PointerEvent) => {
    const [state, last] = [live.current, pointers.current.get(e.pointerId)];
    if (!last) return;
    const spread = () => {
      const [a, b] = [...pointers.current.values()];
      return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    const before = spread();
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (before) state.distance = Math.max(6, Math.min(45, (state.distance * before) / spread()));
    else {
      state.turn -= (e.clientX - last[0]) * 0.006;
      state.tilt = Math.max(0.04, Math.min(1.4, state.tilt + (e.clientY - last[1]) * 0.005));
    }
    state.dirty = true;
  };
  const release = (e: React.PointerEvent) => pointers.current.delete(e.pointerId);

  const keep = (next: Favourite[]) => {
    setFavourites(next);
    try {
      localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
    } catch {
      // Private windows may refuse; the row then lasts until the page closes.
    }
  };
  const liked = favourites.some((f) => f.code === current?.code);
  const like = () => {
    if (!current) return;
    if (liked) return keep(favourites.filter((f) => f.code !== current.code));
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: 200, height: 160 });
    const [view, scale] = [canvasRef.current!, Math.max(200 / canvasRef.current!.width, 160 / canvasRef.current!.height)];
    live.current.dirty = true;
    requestAnimationFrame(() => {
      const [w, h] = [view.width * scale, view.height * scale];
      canvas.getContext('2d')!.drawImage(view, (200 - w) / 2, (160 - h) / 2, w, h);
      keep([{ code: current.code, picture: canvas.toDataURL('image/jpeg', 0.8) }, ...favourites].slice(0, 24));
    });
  };

  /** The first shell of a visit is not in the address bar, so the address is put together here. */
  const address = () => `${window.location.origin}${window.location.pathname}?shell=${current?.code ?? ''}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this address:', address());
    }
  };

  const showDrawings = () => {
    const { mats } = live.current;
    if (!mats || drawings) return setDrawings(null);
    while (mats.steps < STEPS) mats.step();
    mats.measure();
    live.current.dirty = true;
    const plan = planCutting(mats);
    setDrawings({ plan, picture: `data:image/svg+xml,${encodeURIComponent(toSvg(plan))}` });
  };
  const save = (content: Blob, name: string) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(content);
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  const change = (part: Partial<Shell>) => {
    if (live.current.parent) open({ ...live.current.parent, ...part });
  };

  return (
    <div className="breeder">
      <div className="breeder-view" ref={viewRef}>
        <canvas
          ref={canvasRef}
          aria-label="The chosen shell in the garden. Drag to look around."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
            live.current.drifting = false;
          }}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
          onWheel={(e) => {
            live.current.distance = Math.max(6, Math.min(45, live.current.distance * Math.exp(e.deltaY * 0.001)));
            live.current.dirty = true;
          }}
        />
        <div className="breeder-choices">
          <div role="group" aria-label="Garden">
            {GARDENS.map((name, garden) => (
              <button key={name} type="button" aria-pressed={current?.garden === garden} onClick={() => change({ garden })}>
                {name}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Surprise me with">
            {FAMILIES.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={family === name}
                onClick={() => {
                  setFamily(name);
                  surprise(name, current?.garden, current?.large);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        {view === 'curvature' && (
          <figure className="breeder-legend" aria-label="Blue bends like a saddle, yellow bends one way only, red like a dome. Paler is flatter.">
            {[1, 0.75, 0.5, 0.25].flatMap((degree) =>
              [-1, -0.67, -0.33, 0, 0.33, 0.67, 1].map((type) => {
                const [l, a, b] = labOf(degree, type);
                return <i key={`${degree},${type}`} style={{ background: `lab(${l} ${a} ${b})` }} />;
              })
            )}
            <figcaption>
              <span>Saddle</span>
              <span>Single</span>
              <span>Dome</span>
            </figcaption>
          </figure>
        )}
        {drawings && (
          <section className="breeder-drawings" aria-label="Drawings">
            <img src={drawings.picture} alt="The flat mat with every lath in place" />
            <p>
              {drawings.plan.laths.length} laths, {drawings.plan.laths.reduce((sum, { length }) => sum + length, 0).toFixed(0)} m in all,
              the longest {byLength(drawings.plan.laths)[0]?.length.toFixed(2)} m. {drawings.plan.bolts} bolts.
            </p>
            <div>
              <button type="button" className="is-main" onClick={async () => save(await toPdf(drawings.plan, address()), 'timber-shell.pdf')}>
                Save PDF
              </button>
              <button type="button" onClick={() => save(new Blob([toSvg(drawings.plan)], { type: 'image/svg+xml' }), 'timber-shell.svg')}>
                Save SVG
              </button>
              <button type="button" onClick={() => setDrawings(null)}>
                Close
              </button>
            </div>
          </section>
        )}
      </div>

      <div className="breeder-bar">
        <p role="status">{verdict}</p>
        <div>
          <button type="button" className="is-main" onClick={() => surprise(family, current?.garden, current?.large)}>
            Surprise me
          </button>
          <button type="button" aria-pressed={current?.large ?? false} onClick={() => change({ large: !current?.large })}>
            1.5× larger
          </button>
          <button type="button" onClick={() => window.history.back()}>
            Back
          </button>
          <button type="button" aria-pressed={liked} onClick={like}>
            {liked ? '♥ Kept' : '♡ Keep'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (live.current.parent) live.current.mats = new Mats(live.current.parent);
            }}
          >
            Raise again
          </button>
          {([['tight', 'Tight bends'], ['curvature', 'Curvature']] as const).map(([name, label]) => (
            <button
              key={name}
              type="button"
              aria-pressed={view === name}
              onClick={() => {
                const next = view === name ? 'wood' : name;
                Object.assign(live.current, { view: next, dirty: true });
                setView(next);
              }}
            >
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={drawings !== null} onClick={showDrawings}>
            Drawings
          </button>
          <button type="button" onClick={copy}>
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <label>
          Alike
          <input
            type="range"
            min={0.25}
            max={1.5}
            step={0.05}
            value={wild}
            onChange={(e) => setWild(Number(e.target.value))}
            onPointerUp={breed}
            onKeyUp={breed}
          />
          Wild
        </label>
      </div>

      <div className="breeder-relatives">
        {relatives.map((relative, slot) => (
          <button
            key={slot}
            type="button"
            disabled={!relative}
            aria-label={`Relative ${slot + 1}`}
            onClick={() => relative && open(relative.shell, { mats: relative.mats })}
          >
            {relative && <img src={relative.picture} alt="" />}
          </button>
        ))}
      </div>

      {favourites.length > 0 && (
        <div className="breeder-favourites" aria-label="Kept shells">
          {favourites.map(({ code, picture }) => (
            <div key={code}>
              <button type="button" aria-label="Open this kept shell" onClick={() => open(fromCode(code)!)}>
                <img src={picture} alt="" />
              </button>
              <button
                type="button"
                disabled={code === current?.code || fromCode(code)?.tower !== current?.tower}
                title="Mix with the shell on screen. Mats mix with mats, towers with towers."
                onClick={() => live.current.parent && open(live.current.parent, { mats: live.current.mats!, remember: false, partner: fromCode(code) })}
              >
                Cross
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
