import St from 'gi://St';
import Clutter from 'gi://Clutter';

// GNOME 48 brought `orientation`, and GNOME 51 removed `vertical`.
const VERTICAL = St.BoxLayout.find_property('orientation')
    ? { orientation: Clutter.Orientation.VERTICAL }
    : { vertical: true };

/** A box with its children below each other, on every supported GNOME version. */
export const createVerticalBox = properties => new St.BoxLayout({ ...VERTICAL, ...properties });
