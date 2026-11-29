"use client";

import { SiteLink } from "./site-link";
import { useState } from "react";
import styles from "@/app/home.module.css";

const photos = ["bagcharm-bruin", "naamketting", "geborduurde-rugzak", "punniktas", "punnikring"];

export function HomeHeroPhotos({ videoSrc }: { videoSrc?: string }) {
  const [paused, setPaused] = useState(false);
  const [playingVideo, setPlayingVideo] = useState(false);
  return <div className={styles.heroMedia}>
    <SiteLink href="/collecties/bagcharms/" aria-label="Bekijk de bagcharms" className={styles.heroImage}>
      {videoSrc && playingVideo ? <video className={styles.heroVideo} src={videoSrc} autoPlay muted loop playsInline
        preload="none" poster="/images/hero/bagcharm-bruin-560.webp" onError={() => setPlayingVideo(false)} aria-hidden="true" /> :
      <div className={styles.heroSlides} data-paused={paused} aria-hidden="true">
        {photos.map((photo, index) => <img
          key={photo}
          src={`/images/hero/${photo}-560.webp`}
          srcSet={`/images/hero/${photo}-560.webp 560w, /images/hero/${photo}-1100.webp 1100w`}
          sizes="(max-width: 600px) calc(100vw - 36px), 560px"
          width={560} height={747} alt=""
          fetchPriority={index === 0 ? "high" : "low"}
          decoding="async"
        />)}
      </div>}
    </SiteLink>
    {videoSrc && <button type="button" className={styles.heroVideoToggle} onClick={() => setPlayingVideo(!playingVideo)}>
      {playingVideo ? "Toon foto’s" : "Speel video af"}
    </button>}
    {!playingVideo && <button type="button" className={styles.heroMotion} onClick={() => setPaused(!paused)}>
      {paused ? "Afspelen" : "Pauzeren"}
    </button>}
  </div>;
}
