/** How much of the screen the bar at the top covers while the page scrolls. 0 on very low screens, where it scrolls along. */
export const barHeight = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar')) || 0;
