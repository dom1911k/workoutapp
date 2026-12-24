import { Settings } from 'lucide-react';
import type { Nav } from '../App';
import { RoundButton } from './ui';

/** The settings button, top right on every tab. */
export const Gear = ({ nav }: { nav: Nav }) => <RoundButton icon={Settings} label="Settings" onClick={() => nav.open('settings')} className="wide:hidden" />;
