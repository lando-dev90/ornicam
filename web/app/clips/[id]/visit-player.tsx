"use client";

import Image from "next/image";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

type PlayerClip = {
  id: number;
  videoUrl: string;
  thumbUrl: string;
  time: string;
  heading: ReactNode;
  details: ReactNode;
};

/** Plays the clips of a visit one after another. The text follows the current clip. */
export function VisitPlayer({ clips, start }: { clips: PlayerClip[]; start: number }) {
  const [index, setIndex] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const pressedWhileHidden = useRef(false);
  const clip = clips[index];
  const next = clips[index + 1];

  // Next.js keeps a page alive after leaving it, so stop the video.
  useLayoutEffect(() => {
    const element = video.current;
    return () => element?.pause();
  }, []);

  function onEnded() {
    // After the last clip, go back to the first one and wait there.
    setPlaying(Boolean(next));
    setShowControls(!next);
    setIndex(next ? index + 1 : 0);
  }

  function jumpTo(target: number) {
    setPlaying(true);
    setIndex(target);
    if (target === index) video.current?.play();
  }

  return (
    <>
      {clip.heading}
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
        // While they are hidden, a click or the space bar pauses.
        controls={showControls}
        // Safari on iOS sends the click of the tap that starts the video after the video
        // has started. That click must not pause it, so look at where the tap began.
        onPointerDown={() => {
          pressedWhileHidden.current = !showControls;
        }}
        onClick={() => {
          if (pressedWhileHidden.current) video.current?.pause();
          pressedWhileHidden.current = false;
        }}
        onKeyDown={(event) => {
          if (showControls || event.key !== " ") return;
          event.preventDefault();
          video.current?.pause();
        }}
        tabIndex={0}
        muted
        playsInline
        preload="auto"
      />
      {/* Loads the next clip early, for a quick switch. */}
      {playing && next && <video key={next.id} src={next.videoUrl} preload="auto" muted hidden />}

      {clips.length > 1 && (
        <>
          <h2>
            Clip {index + 1} van {clips.length}
          </h2>
          <ul className="clips small">
            {clips.map((c, i) => (
              <li key={c.id}>
                <button onClick={() => jumpTo(i)} aria-current={i === index}>
                  <Image
                    src={c.thumbUrl}
                    alt={`Clip ${i + 1}`}
                    width={960}
                    height={540}
                    unoptimized
                  />
                  <small>{c.time}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {clip.details}
    </>
  );
}
