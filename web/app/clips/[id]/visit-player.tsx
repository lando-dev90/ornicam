"use client";

import Image from "next/image";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Egg } from "@/app/ui/eggs";

type PlayerClip = {
  id: number;
  videoUrl: string;
  thumbUrl: string;
  time: string;
  clock: string;
  heading: ReactNode;
  guesses: ReactNode;
  about: ReactNode;
  detections: ReactNode;
};

/** Plays the clips of a visit one after another. The text follows the current clip. */
export function VisitPlayer({
  clips,
  start,
  children,
}: {
  clips: PlayerClip[];
  start: number;
  children?: ReactNode; // stays the same for every clip
}) {
  const [index, setIndex] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const pressedWhileHidden = useRef(false);
  const clip = clips[index];
  // Before the start there is only the egg: Safari on iOS adds a big play button of its own.
  const controls = playing && showControls;
  const next = clips[index + 1];

  // Next.js keeps a page alive after leaving it, so stop the video.
  useLayoutEffect(() => {
    const element = video.current;
    return () => element?.pause();
  }, []);

  // On a phone the strip is wider than the screen, so bring the current clip to the middle.
  // Not scrollIntoView: that can also scroll the page.
  useEffect(() => {
    const list = strip.current;
    const item = list?.children[index];
    if (!list || !item) return;
    const listBox = list.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    const middle =
      list.scrollLeft + itemBox.left + itemBox.width / 2 - (listBox.left + listBox.width / 2);
    // Stay within the ends: Safari on iOS scrolls past them and then jumps back.
    const end = list.scrollWidth - list.clientWidth;
    list.scrollTo({ left: Math.max(0, Math.min(middle, end)) });
  }, [index]);

  // Every frame, because "timeupdate" fires too rarely for a smooth line on a short clip.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    function draw() {
      const { currentTime = 0, duration = 0 } = video.current ?? {};
      const done = duration > 0 ? currentTime / duration : 0;
      if (progress.current) progress.current.style.transform = `scaleX(${done})`;
      frame = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [playing, index]);

  function onEnded() {
    // After the last clip, go back to the first one and wait there.
    setPlaying(Boolean(next));
    setShowControls(!next);
    setIndex(next ? index + 1 : 0);
  }

  function toggle() {
    if (video.current?.paused) video.current.play();
    else video.current?.pause();
  }

  function jumpTo(target: number) {
    setPlaying(true);
    setIndex(target);
    if (target === index) video.current?.play();
  }

  return (
    <>
      {clip.heading}
      <div className="visit-layout">
        <div className="card player">
          <div className="screen">
            {/* One element for all clips, so full screen survives the switch. */}
            <video
              ref={video}
              src={clip.videoUrl}
              poster={playing ? undefined : clip.thumbUrl}
              autoPlay={playing}
              onPlay={() => {
                setPlaying(true);
                setShowControls(false);
              }}
              onPause={(event) => {
                // Browsers also report a pause at the end of each clip.
                if (!event.currentTarget.ended) setShowControls(true);
              }}
              onEnded={onEnded}
              // The clips are short, so the browser's controls would cover most of them.
              // While they are hidden, a click or the space bar starts or pauses.
              controls={controls}
              // Safari on iOS sends the click of the tap that starts the video after the video
              // has started. That click must not pause it, so look at where the tap began.
              onPointerDown={() => {
                pressedWhileHidden.current = !controls;
              }}
              onClick={() => {
                if (pressedWhileHidden.current) toggle();
                pressedWhileHidden.current = false;
              }}
              onKeyDown={(event) => {
                if (controls || event.key !== " ") return;
                event.preventDefault();
                toggle();
              }}
              tabIndex={0}
              muted
              playsInline
              preload="auto"
            />
            {!playing && (
              <button
                className="egg-play"
                aria-label="Afspelen"
                onClick={() => video.current?.play()}
              >
                <svg viewBox="0 0 34 38" aria-hidden="true">
                  <path d="M2 2 L32 19 L2 36 Z" fill="currentColor" />
                </svg>
              </button>
            )}
          </div>
          {/* Loads the next clip early, for a quick switch. */}
          {playing && next && <video key={next.id} src={next.videoUrl} preload="auto" muted hidden />}
          <div className="clip-head">
            <h2>
              Clip {index + 1} van {clips.length}
            </h2>
            <span>{clip.time}</span>
          </div>
          {clips.length > 1 && (
            <ul className="strip" ref={strip}>
              {clips.map((c, i) => (
                <li key={c.id}>
                  <button
                    onClick={() => jumpTo(i)}
                    aria-current={i === index}
                    aria-label={`Clip ${i + 1}, ${c.time}`}
                  >
                    <Image src={c.thumbUrl} alt="" width={960} height={540} />
                    {playing && i === index && (
                      <span className="clip-progress">
                        <span ref={progress} />
                      </span>
                    )}
                    <span>
                      <Egg index={i} />
                      {c.clock}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="visit-side">
          {clip.guesses}
          {clip.about}
        </div>
        {children}
        {clip.detections}
      </div>
    </>
  );
}
