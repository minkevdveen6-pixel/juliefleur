"use client";

import { useState } from "react";
import styles from "@/app/home.module.css";

const photos = ["bagcharm-bruin", "naamketting", "geborduurde-rugzak", "punniktas", "punnikring"];

export function HomeHeroPhotos() {
  const [paused, setPaused] = useState(false);
  return <div className={styles.heroMedia}>
    <a href="/collecties/bagcharms/" aria-label="Bekijk de bagcharms" className={styles.heroImage}>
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
      </div>
    </a>
    <button type="button" className={styles.heroMotion} onClick={() => setPaused(!paused)}>
      {paused ? "Afspelen" : "Pauzeren"}
    </button>
  </div>;
}
