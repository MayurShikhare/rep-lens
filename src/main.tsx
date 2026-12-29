import React, {useEffect, useMemo, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import type {Criterion, Finding, Frame, Job} from "../shared/types";
import "./style.css";
import {AuthBoundary, useSessionToken} from "./auth/AuthBoundary";
import {ApiError, createApiClient} from "./api";
const localDevelopment = import.meta.env.DEV && import.meta.env.VITE_AUTH_MODE === "local";
const time = (n: number) =>
	`${Math.floor(n / 60)}:${(n % 60).toFixed(1).padStart(4, "0")}`;
const edges = [
	["left_shoulder", "right_shoulder"],
	["left_shoulder", "left_elbow"],
	["left_elbow", "left_wrist"],
	["right_shoulder", "right_elbow"],
	["right_elbow", "right_wrist"],
	["left_shoulder", "left_hip"],
	["right_shoulder", "right_hip"],
	["left_hip", "right_hip"],
	["left_hip", "left_knee"],
	["left_knee", "left_ankle"],
	["right_hip", "right_knee"],
	["right_knee", "right_ankle"],
];

function App() {
	const getToken = useSessionToken();
	const client = useMemo(() => createApiClient(import.meta.env.VITE_API_BASE_URL ?? "", getToken, localDevelopment), [getToken]);
	const api = client.json;
	const [mediaUrl, setMediaUrl] = useState<string>();
	const [mediaAttempt, setMediaAttempt] = useState(0);
	const playbackPosition = useRef(0);
	async function downloadReview() {
		if (!job) return;
		try {
			const url = URL.createObjectURL(await client.blob(`/api/jobs/${encodeURIComponent(job.id)}/export`));
			const link = document.createElement("a");
			link.href = url; link.download = `replens-review-${job.id}.json`; link.click();
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch (e) { setError((e as Error).message); }
	}
	async function openSource(page: number) {
		const tab = window.open("about:blank", "_blank");
		if (tab) tab.opener = null;
		try {
			const url = URL.createObjectURL(await client.blob("/api/source"));
			if (tab) tab.location.href = `${url}#page=${page + 3}`;
			else setError("Allow popups to view the reference document.");
			setTimeout(() => URL.revokeObjectURL(url), 300_000);
		} catch (e) { tab?.close(); setError((e as Error).message); }
	}
	const [job, setJob] = useState<Job | null>(null),
		[criteria, setCriteria] = useState<Criterion[]>([]),
		[error, setError] = useState(""),
		[uploading, setUploading] = useState(false),
		[current, setCurrent] = useState(0),
		[selected, setSelected] = useState<string>(""),
		[overlay, setOverlay] = useState(true),
		[drag, setDrag] = useState(false),
		[configured, setConfigured] = useState<boolean | null>(null);
	const video = useRef<HTMLVideoElement>(null),
		fileInput = useRef<HTMLInputElement>(null);
	useEffect(() => {
		const existing = new URLSearchParams(location.search).get("job");
		if (existing)
			api<Job>(`/api/jobs/${encodeURIComponent(existing)}`)
				.then((j) => {
					setJob(j);
					setSelected(j.evidence?.reps[0]?.id ?? "set");
				})
				.catch((e) => setError(e.message));
		api<{criteria: Criterion[]}>("/api/criteria")
			.then((v) => setCriteria(v.criteria))
			.catch((e) => setError(e.message));
		api<{assessmentConfigured: boolean}>("/api/health")
			.then((v) => setConfigured(v.assessmentConfigured))
			.catch(() =>
				setError(
					"Cannot reach the analysis service. Please try again shortly.",
				),
			);
	}, [api]);
	useEffect(() => {
		if (!job || ["complete", "failed"].includes(job.status)) return;
		let active = true;
		const id = setInterval(
			() =>
				api<Job>(`/api/jobs/${job.id}`)
					.then((j) => {
						if (active) {
							setJob(j);
							if (j.evidence?.reps.length)
								setSelected((s) => s || j.evidence!.reps[0].id);
						}
					})
					.catch((e) => {
						if (active) setError(e.message);
					}),
			1200,
		);
		return () => {
			active = false;
			clearInterval(id);
		};
	}, [job?.id, job?.status, api]);
	useEffect(() => {
		const player = video.current;
		if (!player) return;
		let frame = 0;
		const tick = () => {
			setCurrent(player.currentTime);
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [job?.id]);

	useEffect(() => {
		if (!job?.evidence) return;
		let active = true;
		let objectUrl: string | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const path = `/api/jobs/${encodeURIComponent(job.id)}`;
		async function load() {
			try {
				let url: string;
				try {
					const media = await api<{url: string; expiresAt?: string}>(`${path}/media-url`);
					url = media.url;
					if (media.expiresAt && active) {
						const delay = Date.parse(media.expiresAt) - Date.now() - 60_000;
						if (Number.isFinite(delay)) timer = setTimeout(load, Math.max(10_000, delay));
					}
				} catch (e) {
					if (!(e instanceof ApiError) || ![404, 501].includes(e.status)) throw e;
					objectUrl = URL.createObjectURL(await client.blob(`${path}/media`));
					url = objectUrl;
				}
				if (active) {
					playbackPosition.current = video.current?.currentTime ?? 0;
					setMediaUrl(url);
				} else if (objectUrl) URL.revokeObjectURL(objectUrl);
			} catch (e) { if (active) setError((e as Error).message); }
		}
		void load();
		return () => { active = false; if (timer) clearTimeout(timer); if (objectUrl) URL.revokeObjectURL(objectUrl); };
	}, [job?.id, !!job?.evidence, client, mediaAttempt]);

	async function upload(file?: File) {
		if (!file) return;
		setError("");
		setUploading(true);
		const data = new FormData();
		data.append("video", file);
		try {
			const created = await api<Job>("/api/jobs", {method: "POST", body: data});
			setCurrent(0);
			setMediaUrl(undefined);
			playbackPosition.current = 0;
			setMediaAttempt(0);
			setSelected("");
			setJob(created);
			history.replaceState(null, "", `?job=${created.id}`);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setUploading(false);
			if (fileInput.current) fileInput.current.value = "";
		}
	}
	const busy =
		uploading || (!!job && !["complete", "failed"].includes(job.status));
	const evidence = job?.evidence;
	const nearest = evidence?.frames.reduce<Frame | undefined>(
		(best, f) =>
			!best || Math.abs(f.time - current) < Math.abs(best.time - current)
				? f
				: best,
		undefined,
	);
	const frame =
		nearest && Math.abs(nearest.time - current) < 0.25 ? nearest : undefined;
	function seek(t: number | null) {
		if (t !== null && video.current) {
			video.current.currentTime = t;
			setCurrent(t);
		}
	}
	const rep = evidence?.reps.find((r) => r.id === selected);
	const findings =
		selected === "set"
			? job?.assessment?.set_findings
			: job?.assessment?.rep_findings.filter((f) => f.rep_id === selected);
	const activeRep = evidence?.reps.find(
		(r) =>
			r.start !== null &&
			r.end !== null &&
			current >= r.start &&
			current <= r.end,
	);
	const trails: string[][] = [[]];
	let previousTime: number | null = null;
	for (const f of evidence?.frames ?? []) {
		if (f.time > current || f.time < current - 2) continue;
		if (!f.bar) {
			if (trails.at(-1)!.length) trails.push([]);
			previousTime = null;
			continue;
		}
		if (previousTime !== null && f.time - previousTime > 0.25) trails.push([]);
		trails.at(-1)!.push(`${f.bar.x * 1000},${f.bar.y * 1000}`);
		previousTime = f.time;
	}
	return (
		<main>
			<header>
				<a
					className="brand"
					href="/"
					aria-label="RepLens home"
				>
					<span className="brand-icon" aria-hidden="true">R.</span> RepLens
					<span className="brand-sep">/</span>
					<span className="brand-sub">squat review</span>
				</a>
				<span className="local">
					<i /> Private workspace
				</span>
			</header>
			<section className="intro">
				<div className="eyebrow">A CLOSER LOOK AT EVERY REP</div>
				<h1>
					Your movement.
					<br />
					<span>Made clearer.</span>
				</h1>
				<p>
					Review your squat with synchronized tracking and feedback grounded in
					the supplied squat reference.
				</p>
			</section>
			<input
				ref={fileInput}
				type="file"
				accept="video/*,.mkv"
				hidden
				onChange={(e) => upload(e.target.files?.[0])}
			/>
			{!job ? (
				<section
					className={`upload ${drag ? "drag" : ""}`}
					onDragOver={(e) => {
						e.preventDefault();
						setDrag(true);
					}}
					onDragLeave={() => setDrag(false)}
					onDrop={(e) => {
						e.preventDefault();
						setDrag(false);
						if (!busy) upload(e.dataTransfer.files[0]);
					}}
				>
					<div className="upload-icon">↑</div>
					<h2>Bring your next set into focus</h2>
					<p>Drop a squat video here, or choose one from your computer.</p>
					<button
						className="primary"
						disabled={busy}
						onClick={() => fileInput.current?.click()}
					>
						{uploading ? "Uploading…" : "Choose video"}
					</button>
					<p className="small">
						Aim for a short clip, around 10 seconds · 15 seconds max · Up to 150
						MB
					</p>
					<div className="recording">
						<span>
							01 <strong>Film from the side</strong>
						</span>
						<span>
							02 <strong>Keep feet and bar in frame</strong>
						</span>
						<span>
							03 <strong>Use a steady camera</strong>
						</span>
					</div>
				</section>
			) : (
				<>
					<div className="review-heading">
						<div>
							<span className="eyebrow">YOUR SESSION</span>
							<h2 title={job.filename}>{job.filename}</h2>
						</div>
						<button
							className="secondary"
							disabled={busy}
							onClick={() => fileInput.current?.click()}
						>
							Upload another video
						</button>
					</div>
					{busy && (
						<div
							className="progress"
							role="status"
							aria-live="polite"
						>
							<div>
								<span className="spinner" />
								{job.stage}
								<span>{Math.round(job.progress * 100)}%</span>
							</div>
							<div className="track">
								<div style={{width: `${job.progress * 100}%`}} />
							</div>
							<p>
								Tracking and assessment are in progress. This can take
								longer than the clip itself.
							</p>
						</div>
					)}
					{job.status === "failed" && (
						<div
							className="alert"
							role="alert"
						>
							<strong>We couldn’t analyze this video.</strong>
							<p>{job.error}</p>
							<p>
								Try a short, playable video with one lifter clearly visible.
							</p>
						</div>
					)}
					<div className="workspace">
						<section className="video-panel">
							<div className="panel-heading">
								<span>Movement review</span>
								<label>
									<input
										type="checkbox"
										checked={overlay}
										onChange={(e) => setOverlay(e.target.checked)}
									/>{" "}
									Show tracking
								</label>
							</div>
							<div className="video-stage">
								<div
									className="video-wrap"
									style={
										evidence
											? {aspectRatio: `${evidence.width}/${evidence.height}`}
											: {}
									}
								>
									<video
										ref={video}
										controls
										playsInline
										src={evidence ? mediaUrl : undefined}
										onLoadedMetadata={() => { if (video.current) video.current.currentTime = playbackPosition.current; }}
										onError={() => {
											if (mediaAttempt === 0) { setMediaAttempt(1); return; }
											setError(
												"The browser could not load the normalized video. Reload the review or try uploading again.",
											);
										}}
										onTimeUpdate={(e) =>
											setCurrent(e.currentTarget.currentTime)
										}
									/>
									{overlay && frame && (
										<svg
											viewBox="0 0 1000 1000"
											preserveAspectRatio="none"
											className="overlay"
											aria-label="Estimated body landmarks and bar path"
										>
											{edges.map(([a, b]) => {
												const p = frame.landmarks.find((x) => x.name === a),
													q = frame.landmarks.find((x) => x.name === b);
												return p &&
													q &&
													(p.confidence ?? 1) > 0.35 &&
													(q.confidence ?? 1) > 0.35 ? (
													<line
														key={a + b}
														x1={p.x * 1000}
														y1={p.y * 1000}
														x2={q.x * 1000}
														y2={q.y * 1000}
													/>
												) : null;
											})}
											{frame.landmarks
												.filter((p) => (p.confidence ?? 1) > 0.35)
												.map((p) => (
													<circle
														key={p.name}
														cx={p.x * 1000}
														cy={p.y * 1000}
														r="5"
													/>
												))}
											{frame.bar && (
												<>
													{trails
														.filter((t) => t.length > 1)
														.map((t, i) => (
															<polyline
																key={i}
																className="bar-path"
																points={t.join(" ")}
															/>
														))}
													<circle
														className="bar-point"
														cx={frame.bar.x * 1000}
														cy={frame.bar.y * 1000}
														r="10"
													/>
												</>
											)}
										</svg>
									)}
								</div>
							</div>
							<div className="video-meta">
								<span>
									{time(current)} {evidence && `/ ${time(evidence.duration)}`}
								</span>
								<span>
									{activeRep
										? `Rep ${evidence!.reps.indexOf(activeRep) + 1}`
										: "Between repetitions"}
								</span>
							</div>
							<div className="legend">
								<span className="mint-dot" /> Estimated body points{" "}
								<span className="gold-dot" /> Bar / plate proxy
							</div>
							<p className="small inset">
								Tracking is an estimate. Missing or unreliable points are
								hidden; a skeleton alone cannot establish depth or back shape.
							</p>
							{evidence && (
								<div
									className="timeline"
									aria-label="Repetition timeline"
								>
									{evidence.reps.map((r, i) => (
										<button
											key={r.id}
											onClick={() => {
												setSelected(r.id);
												seek(r.bottom ?? r.start);
											}}
											className={selected === r.id ? "active" : ""}
										>
											Rep {i + 1}
											<small>
												{r.bottom !== null
													? time(r.bottom)
													: "Bottom uncertain"}
												{r.incomplete ? " · partial" : ""}
											</small>
										</button>
									))}
								</div>
							)}
						</section>
						<section className="feedback-panel">
							<div className="panel-heading">
								<span>Source-grounded feedback</span>
								<span className="reference-tag">The Squat</span>
							</div>
							{!evidence ? (
								<div className="empty">
									<div className="empty-icon">◎</div>
									<h3>One rep at a time</h3>
									<p>
										Your repetitions and evidence-linked findings will appear
										here once analysis finishes.
									</p>
								</div>
							) : (
								<>
									<div
										className="tabs"
										role="group"
										aria-label="Choose repetition"
									>
										{evidence.reps.map((r, i) => (
											<button
												className={selected === r.id ? "active" : ""}
												onClick={() => {
													setSelected(r.id);
													seek(r.bottom ?? r.start);
												}}
												key={r.id}
											>
												Rep {i + 1}
											</button>
										))}
										<button
											className={selected === "set" ? "active" : ""}
											onClick={() => setSelected("set")}
										>
											Setup
										</button>
									</div>
									{!evidence.reps.length && (
										<div className="notice">
											<strong>No reliable repetitions detected</strong>
											<p>
												The clip may be unsuitable or too incomplete. No
												repetitions or findings have been invented.
											</p>
										</div>
									)}
									{job.assessmentError && (
										<div className="notice">
											<strong>AI assessment unavailable</strong>
											<p>{job.assessmentError}</p>
											<button
												className="secondary"
												disabled={busy}
												onClick={async () => {
													try {
														setJob(
															await api<Job>(`/api/jobs/${job.id}/assess`, {
																method: "POST",
															}),
														);
													} catch (e) {
														setError((e as Error).message);
													}
												}}
											>
												Retry assessment
											</button>
										</div>
									)}
									{job.assessment && (
										<>
											<div className="rep-heading">
												<h3>
													{selected === "set"
														? "Setup & rack procedure"
														: `Rep ${evidence.reps.findIndex((r) => r.id === selected) + 1}`}
												</h3>
												<span>
													{rep?.incomplete
														? "Partial repetition"
														: rep?.bottom !== null && rep?.bottom !== undefined
															? `Candidate bottom at ${time(rep.bottom)}`
															: ""}
												</span>
											</div>
											<p className="small inset">
												Results describe individual criteria. Unresolved checks
												are not a pass or a score.
											</p>
											<div className="findings">
												{findings?.map((f) => (
													<FindingCard
														key={f.criterion_id}
														finding={f}
														criterion={criteria.find(
															(c) => c.id === f.criterion_id,
														)}
														seek={seek}
														openSource={openSource}
													/>
												))}
											</div>
										</>
									)}
								</>
							)}
						</section>
					</div>
					{evidence && (
						<section className="details">
							<details open={!!evidence.limitations.length}>
								<summary>
									Recording & analysis limitations{" "}
									<span>{evidence.limitations.length}</span>
								</summary>
								<ul>
									{evidence.limitations.map((l, i) => (
										<li key={i}>{l}</li>
									))}
								</ul>
							</details>
							<details>
								<summary>Assessment provenance</summary>
								<p>
									{job.assessment
										? `Rulebook v${job.assessment.skill_version} · ${job.assessment.source_id}`
										: "No completed AI assessment for this video."}
								</p>
								{job.assessment && (
									<code>{job.assessment.skill_content_hash}</code>
								)}
								<p>
									Reference pages are numbered within the 35-page excerpt.
									Source links open the corresponding page in the combined PDF.
								</p>
							</details>
							<a
								className="download"
								href="#download"
								onClick={(event) => { event.preventDefault(); void downloadReview(); }}
							>
								Download review data
							</a>
						</section>
					)}
				</>
			)}
			{error && (
				<div
					className="alert"
					role="alert"
				>
					{error}
					<button
						onClick={() => setError("")}
						aria-label="Dismiss error"
					>
						×
					</button>
				</div>
			)}
			{!job && configured === false && (
				<p className="config-note">
					AI assessment is currently unavailable. Please contact the workspace owner.
				</p>
			)}
			<footer>
				<span>Built for considered feedback.</span>
				<span>Evidence first. Uncertainty included.</span>
			</footer>
		</main>
	);
}
function FindingCard({
	finding: f,
	criterion,
	seek,
	openSource,
}: {
	finding: Finding;
	criterion?: Criterion;
	seek: (t: number) => void;
	openSource: (page: number) => Promise<void>;
}) {
	return (
		<details
			className={`finding ${f.result === "meets standard" ? "pass" : f.result === "does not meet standard" ? "fail" : "unknown"}`}
		>
			<summary>
				<span>{criterion?.title ?? f.criterion_id}</span>
				<span className="badge">{f.result}</span>
				<svg className="finding-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
					<path d="m6 9 6 6 6-6" />
				</svg>
			</summary>
			<div className="finding-body">
				<p>{f.explanation}</p>
				<p className="cue">{f.feedback}</p>
				{f.evidence.map((e, i) => (
					<button
						className="timestamp"
						key={i}
						onClick={() => seek(e.time)}
					>
						{time(e.time)} · {e.observation}
					</button>
				))}
				{f.uncertainty.length > 0 && (
					<p className="uncertainty">{f.uncertainty.join(" ")}</p>
				)}
				<div className="sources">
					Source:{" "}
					{f.source.reference_pages.map((p) => (
						<a
							key={p}
							href="#source"
							onClick={(event) => { event.preventDefault(); void openSource(p); }}
							target="_blank"
							rel="noreferrer"
						>
							p. {p}
						</a>
					))}
					<span>{f.source.section}</span>
				</div>
			</div>
		</details>
	);
}
createRoot(document.getElementById("root")!).render(
	<React.StrictMode>
		<AuthBoundary localDevelopment={localDevelopment} publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}>
			<App />
		</AuthBoundary>
	</React.StrictMode>,
);
