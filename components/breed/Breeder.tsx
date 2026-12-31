'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { ModeSwitch } from '@/components/ui/shared/ModeSwitch';
import { explain, judge, missing, type Verdict } from '@/lib/breed/build';
import { type CuttingPlan, planCutting } from '@/lib/breed/cutting';
import { labOf } from '@/lib/breed/curvature';
import { describeModel, shoppingList, toModelPdf, toPdf, toSvg } from '@/lib/breed/drawing';
import { GardenScene } from '@/lib/breed/garden-scene';
import { cross, fromCode, GARDENS, mutate, randomShell, type Shell, toCode } from '@/lib/breed/genes';
import type { View } from '@/lib/breed/lath-mesh';
import { type ModelPlan, planModel } from '@/lib/breed/model';
import { Mats, settled, STEPS } from '@/lib/breed/mat';
import type { RaiseRequest, RaiseResult } from '@/lib/breed/raise.worker';

import './breeder.css';

const RELATIVES = 8;
const PICTURE = { width: 300, height: 240 };
const FAVOURITES_KEY = 'breed-favourites';
/** Laths that gather into one foot like a basket: what a first visit starts with. */
const FIRST = 'BW5da7sT8merQvpZrHImbqUwowv6_6tEpe8hR';

type Favourite = { code: string; picture: string };
/** `verdict` is only there when breeding towards buildable shells. */
type Relative = { shell: Shell; mats: Mats; picture: string; verdict: Verdict | null };
/** `kept` counts the working shells this place has already chosen from. */
type Job = { slot: number; tries: number; kept: number };

/** One for the page itself stays free; more than four gains little for eight relatives. */
const WORKERS = 4;

/** Tries for one place before a shell that only nearly works is shown. */
const MAX_TRIES = 12;
/** Working shells that every place chooses from when breeding towards buildable ones. */
const CHOICE = 3;
/** Rounds that breeding by itself lasts at most. */
const ROUNDS = 12;

const off = (relative: Relative | null) => (relative?.verdict ? missing(relative.verdict) : Infinity);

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

type OpenOptions = {
  /** Its finished simulation and verdict, if there are any. */
  mats?: Mats;
  verdict?: Verdict | null;
  /** How the address bar takes it up, or not at all. */
  remember?: 'pushState' | 'replaceState' | null;
  partner?: Shell | null;
  /** Rounds to go on breeding by itself. */
  rounds?: number;
};

const NONE: (Relative | null)[] = Array.from({ length: RELATIVES }, () => null);

export const Breeder: React.FC = () => {
  const viewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [relatives, setRelatives] = useState<(Relative | null)[]>(NONE);
  const [favourites, setFavourites] = useState<Favourite[]>([]);
  const [current, setCurrent] = useState<{ code: string; garden: number; tower: boolean; large: boolean } | null>(null);
  /** Configurator design in the address: made from this shell, or on its own if no shell is given with it. */
  const [design, setDesign] = useState<{ state: string; own: boolean } | null>(null);
  const [verdict, setVerdict] = useState<{ text: string; works: boolean } | null>(null);
  const [buildable, setBuildable] = useState(false);
  /** Rounds left while breeding by itself. */
  const [rounds, setRounds] = useState(0);
  const [family, setFamily] = useState<Family>('Both');
  const [wild, setWild] = useState(0.8);
  const [view, setView] = useState<View>('wood');
  const [copied, setCopied] = useState(false);
  const [drawings, setDrawings] = useState<{ plan: CuttingPlan; model: ModelPlan; picture: string } | null>(null);

  /** Everything the animation loop needs; it runs outside React. */
  const live = useRef({
    parent: null as Shell | null,
    partner: null as Shell | null,
    mats: null as Mats | null,
    /** The last shell that was checked for building, and how far it is from that. */
    judged: null as Mats | null,
    verdict: null as Verdict | null,
    missing: Infinity,
    relatives: NONE,
    buildable: false,
    rounds: 0,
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

  /** Finishes raising and says whether the shell can be built. */
  const check = useCallback((mats: Mats, known?: Verdict | null) => {
    while (mats.steps < STEPS) mats.step();
    mats.measure();
    const verdict = known ?? judge(mats);
    Object.assign(live.current, { judged: mats, verdict, missing: missing(verdict), dirty: true });
    setVerdict({ text: explain(verdict, mats.height), works: verdict.works });
  }, []);

  const goOn = useCallback((rounds: number) => {
    live.current.rounds = rounds;
    setRounds(rounds);
  }, []);

  /** Gives waiting shells to workers that have nothing to do. */
  const feed = useCallback(() => {
    const { idle, waiting } = live.current;
    while (idle.length > 0 && waiting.length > 0) idle.pop()!.postMessage(waiting.shift());
  }, []);

  const propose = useCallback((slot: number, tries: number, kept = 0) => {
    const state = live.current;
    const { parent, partner, buildable } = state;
    // Buildable shells are rare, so steps towards them are smaller.
    const wild = state.wild * (buildable ? 0.6 : 1);
    const child = partner ? cross(parent!, partner, Math.random) : parent!;
    // After several failures stay closer to the parent, which is known to work.
    const shell = mutate(child, tries > 5 ? 0.15 : partner ? wild * 0.3 : wild * (0.7 + (slot % 4) * 0.15), Math.random);
    state.jobs.set(++state.requests, { slot, tries, kept });
    state.waiting.push({ id: state.requests, code: toCode(shell), goal: buildable ? state.missing : null });
    feed();
  }, [feed]);

  const breed = useCallback(() => {
    live.current.jobs.clear();
    live.current.waiting.length = 0;
    live.current.relatives = [...NONE];
    for (let slot = 0; slot < RELATIVES; slot++) propose(slot, 0);
    setRelatives(NONE);
  }, [propose]);

  /** Makes a shell the parent. */
  const open = useCallback(
    (shell: Shell, { mats, verdict, remember = 'pushState', partner = null, rounds = 0 }: OpenOptions = {}) => {
      const state = live.current;
      const code = toCode(shell);
      Object.assign(state, { parent: shell, partner, mats: mats ?? new Mats(shell), dirty: true });
      if (!mats) for (let n = 0; n < STEPS * 0.75; n++) state.mats!.step();
      Object.assign(state, viewOf(state.mats!));
      if (remember) window.history[remember](null, '', `?shell=${code}`);
      // Opening another shell writes an address without the design, which belonged to the one before.
      const address = new URLSearchParams(window.location.search);
      setDesign(address.has('state') ? { state: address.get('state')!, own: !fromCode(address.get('shell')) } : null);
      setDrawings(null);
      goOn(rounds);
      if (verdict && verdict.sag !== null) check(state.mats!, verdict);
      else {
        state.missing = Infinity;
        setVerdict(null);
      }
      setCurrent({ code, garden: shell.garden, tower: shell.tower, large: shell.large });
      breed();
    },
    [breed, check, goOn]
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
    open(fromAddress() ?? fromCode(FIRST)!, { remember: null });
    const page = window.location.pathname;
    const onBack = () => {
      // Back can also lead to another page, which is about to replace this one.
      if (window.location.pathname === page) open(fromAddress() ?? fromCode(FIRST)!, { remember: null });
    };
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
    /** Goes on with the best relative, or tries again if none is closer to buildable. */
    const nextRound = () => {
      const best = state.relatives.reduce((a, b) => (off(b) < off(a) ? b : a));
      const left = Math.min(off(best), state.missing) === 0 ? 0 : state.rounds - 1;
      if (best && off(best) < state.missing) return open(best.shell, { ...best, remember: 'replaceState', rounds: left });
      goOn(left);
      if (left > 0) breed();
    };

    state.onRaised = ({ id, code, works, position, verdict }) => {
      const job = state.jobs.get(id);
      if (!job) return;
      state.jobs.delete(id);
      if (!works && job.tries < MAX_TRIES) return propose(job.slot, job.tries + 1, job.kept);
      const shell = fromCode(code)!;
      const mats = settled(shell, position);
      const relative: Relative = { shell, mats, picture: '', verdict };
      if (!state.relatives[job.slot] || off(relative) < off(state.relatives[job.slot]!)) {
        small.show(mats, 'wood');
        const { distance, height } = viewOf(mats);
        small.look(-1.05, shell.tower ? 0.14 : 0.3, { distance: distance * (shell.tower ? 0.95 : 0.86), height });
        small.render();
        relative.picture = small.renderer.domElement.toDataURL('image/jpeg', 0.85);
        state.relatives[job.slot] = relative;
        setRelatives([...state.relatives]);
      }
      if (state.rounds > 0 && off(relative) === 0) nextRound();
      else if (state.buildable && off(state.relatives[job.slot]!) > 0 && job.kept + 1 < CHOICE) propose(job.slot, 0, job.kept + 1);
      else if (state.rounds > 0 && state.jobs.size === 0) nextRound();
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
      if (mats.steps >= STEPS && state.judged !== mats) check(mats);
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
  }, [breed, check, goOn, open, propose]);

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
    const { mats, parent } = live.current;
    if (!mats || !parent || drawings) return setDrawings(null);
    if (live.current.judged !== mats) check(mats);
    const plan = planCutting(mats, live.current.verdict!);
    setDrawings({ plan, model: planModel(parent, mats), picture: `data:image/svg+xml,${encodeURIComponent(toSvg(plan))}` });
  };
  const save = (content: Blob, name: string) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(content);
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  const switchBuildable = () => {
    live.current.buildable = !buildable;
    setBuildable(!buildable);
    goOn(0);
    breed();
  };
  /** A new entry in the history first, so that Back returns to where this began. */
  const breedAlone = () => {
    const { parent, mats, judged } = live.current;
    if (rounds > 0) return goOn(0);
    if (!parent || !mats) return;
    if (judged !== mats) check(mats);
    if (live.current.missing === 0) return;
    window.history.pushState(null, '', `?shell=${toCode(parent)}`);
    goOn(ROUNDS);
    breed();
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
        <ModeSwitch
          mode="breed"
          shell={design?.own ? null : (current?.code ?? null)}
          state={design?.state ?? null}
          onLeave={() => goOn(0)}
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
              To buy: {shoppingList(drawings.plan).slice(0, drawings.plan.blocks > 0 ? 4 : 3).map(([amount, thing]) => `${amount} ${thing.split(',')[0]}`).join(', ')}.
              <br />
              {describeModel(drawings.model)}
            </p>
            <div>
              <button type="button" className="is-main" onClick={async () => save(await toPdf(drawings.plan, address()), 'timber-shell.pdf')}>
                Save PDF
              </button>
              <button type="button" onClick={async () => save(await toModelPdf(drawings.model, address()), 'table-model.pdf')}>
                Save model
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
        <p role="status">
          {rounds > 0 && `Round ${ROUNDS + 1 - rounds} of ${ROUNDS}. `}
          {design?.own && 'A configurator design cannot be bred, so here is another shell; Configure leads back to yours. '}
          {verdict?.text ?? 'Checking whether it can be built …'}
        </p>
        <div>
          <button type="button" className="is-main" onClick={() => surprise(family, current?.garden, current?.large)}>
            Surprise me
          </button>
          <button type="button" aria-pressed={buildable} onClick={switchBuildable}>
            Towards buildable
          </button>
          {buildable && (rounds > 0 || !verdict?.works) && (
            <button type="button" onClick={breedAlone}>
              {rounds > 0 ? 'Stop' : 'Breed by itself'}
            </button>
          )}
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
            aria-label={`Relative ${slot + 1}${off(relative) === 0 ? ', can be built' : ''}`}
            onClick={() => relative && open(relative.shell, { mats: relative.mats, verdict: relative.verdict })}
          >
            {relative && <img src={relative.picture} alt="" />}
            {off(relative) === 0 && <b>Buildable</b>}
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
                onClick={() => live.current.parent && open(live.current.parent, { mats: live.current.mats!, remember: null, partner: fromCode(code) })}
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
