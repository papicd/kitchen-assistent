import styles from "./CookingPot.module.scss";

type CookingPotProps = {
  className?: string;
};

const FLAMES = [
  { x: 45, delay: "0s" },
  { x: 60, delay: "-0.3s" },
  { x: 75, delay: "-0.45s" },
];

const BUBBLES = [
  { cx: 45, cy: 58, r: 2.6, delay: "0s" },
  { cx: 73, cy: 63.5, r: 2.2, delay: "-0.5s" },
  { cx: 62, cy: 55.5, r: 1.8, delay: "-1s" },
];

const STEAM = [
  { x: 38, y: 43, delay: "0s" },
  { x: 55, y: 38, delay: "-0.8s" },
  { x: 86, y: 42, delay: "-1.6s" },
];

/** Decorative artwork: a wooden spoon stirring a pot of soup. */
export function CookingPot({ className = "" }: CookingPotProps) {
  return (
    <svg
      className={`${styles.art} ${className}`.trim()}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
    >
      {FLAMES.map(({ x, delay }) => (
        <g key={x} transform={`translate(${x} 118)`}>
          <path
            className={styles.flame}
            style={{ animationDelay: delay }}
            d="M0 0C-4.6 0-6.4-4.4-3.8-8.2-2.4-10.2-1-11.4-.9-13.6 2.8-11.6 5.8-7.8 5.3-4.1 4.9-1.4 2.8 0 0 0Z"
          />
        </g>
      ))}

      <path className={styles.handle} d="M25 68C14 65 9 69 10 74s8 7 16 5" />
      <path className={styles.handle} d="M95 68c11-3 16 1 15 6s-8 7-16 5" />
      <path
        className={styles.body}
        d="M22.5 59 25 88c.9 10 7 15.5 17 15.5h36c10 0 16.1-5.5 17-15.5l2.5-29Z"
      />
      <path
        className={styles.bodyShade}
        d="M97.5 59 95 88c-.9 10-7 15.5-17 15.5H64c15-3 22.5-14 24-33.5Z"
      />
      <path className={styles.shine} d="M31 80c.6 9 3.4 14.2 8.5 16" />

      <ellipse className={styles.rim} cx="60" cy="59" rx="38" ry="14" />
      <ellipse className={styles.inside} cx="60" cy="59.2" rx="34" ry="11.5" />
      <ellipse className={styles.soup} cx="60" cy="60.7" rx="31.5" ry="9.9" />

      {/* Squashed on Y so everything rotating inside follows the soup's perspective. */}
      <g transform="translate(60 60.7) scale(1 .325)">
        <g className={styles.swirl}>
          <path className={styles.wake} d="M-13.9-8A16 16 0 0 1 13.1-9.2" />
          <path className={styles.wake} d="M25 5A25.5 25.5 0 0 1 2 25.4" />
          <path className={styles.wake} d="M-25-5A25.5 25.5 0 0 1-12-22.5" />
          <circle className={styles.carrot} cx="-12" cy="17" r="4" />
          <circle className={styles.carrot} cx="17" cy="-19" r="3.6" />
          <circle className={styles.herb} cx="-23" cy="4" r="3.2" />
          <circle className={styles.herb} cx="4" cy="19" r="2.8" />
        </g>
      </g>

      {BUBBLES.map(({ delay, ...circle }) => (
        <circle key={delay} className={styles.bubble} style={{ animationDelay: delay }} {...circle} />
      ))}

      {STEAM.map(({ x, y, delay }) => (
        <path
          key={x}
          className={styles.steam}
          style={{ animationDelay: delay }}
          d={`M${x} ${y}c-5-6 5-9 0-16`}
        />
      ))}

      {/* Separate X and Y sine motions combine into the spoon's elliptical path. */}
      <g transform="translate(60 60.7)">
        <g className={styles.stirX}>
          <g className={styles.stirY}>
            <g className={styles.tilt}>
              <path
                className={styles.spoon}
                d="M-2.4-15-3-48.5a3 3 0 0 1 6 0L2.4-15C2.7-12.6 7.8-10.6 7.8-3.4 7.8-1 7.5.6 7 1.8H-7C-7.5.6-7.8-1-7.8-3.4-7.8-10.6-2.7-12.6-2.4-15Z"
              />
              <path
                className={styles.spoonShade}
                d="M-4.3 1.8C-5.4-3.6-3.5-8.8 0-8.8S5.4-3.6 4.3 1.8Z"
              />
              <circle className={styles.spoonHole} cy="-47.5" r="1.1" />
            </g>
            <ellipse className={styles.ripple} cy="1.8" rx="9.8" ry="3.1" />
            <path className={styles.rippleEdge} d="M-9.8 1.8A9.8 3.1 0 0 0 9.8 1.8" />
          </g>
        </g>
      </g>
    </svg>
  );
}
