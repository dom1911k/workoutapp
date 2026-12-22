import { demo } from './demo';
import { isNative } from './native';

/** Rack as a website, on my laptop: the data comes from the phone through my Google Drive (§11.1). */
export const website = !isNative && !demo;

/** The laptop's version of the screens. The screenshot tool can show it with made-up data. */
export const laptop = website || (demo && localStorage.getItem('rack.demo.laptop') === '1');
