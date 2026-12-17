import type { JSX } from 'preact';

import { RadioGroup } from '@components/controls/RadioGroup';
import { ToggleSwitch } from '@components/controls/ToggleSwitch';
import { InfoIcon } from '@components/data/Icons';
import { TooltipDiv } from '@components/layout/Tooltip';

import { setSignal } from '../../../utils/helper';
import { alwaysShowScoreDetails, defaultReadyState, showKeyboardHints } from '../../../utils/preferences';
import type { ThemePreference } from '../../../utils/switchTheme';
import { themePreference } from '../../../utils/switchTheme';

export const UserSettings = (): JSX.Element => {
  return (
    <div className="user-settings">
      <div className="setting-item">
        <span>Colour Scheme</span>
        <RadioGroup<ThemePreference>
          groupId="theme-group"
          name="theme"
          options={[
            { label: 'Auto', value: 'auto' },
            { label: 'Dark', value: 'dark' },
            { label: 'Light', value: 'light' },
          ]}
          value={themePreference.value}
          onChange={setSignal(themePreference)}
        />
      </div>

      <hr className="divider" />

      <div className="setting-item keyboard-only">
        <span>Accessibility</span>
        <div className="toggle-setting">
          <ToggleSwitch
            id="keyboard-hints"
            label="Show keyboard hints"
            checked={showKeyboardHints.value}
            onChange={setSignal(showKeyboardHints)}
          />
        </div>
      </div>

      <div className="setting-item">
        <span>Game Flow</span>

        <div className="toggle-setting">
          <ToggleSwitch
            id="show-score-details"
            label="Always show score details"
            checked={alwaysShowScoreDetails.value}
            onChange={setSignal(alwaysShowScoreDetails)}
          />
          <TooltipDiv
            text="When enabled, score details are automatically displayed after each round. Activate this if you want to see the details anyway to save yourself an additional click."
            className="info"
          >
            <InfoIcon />
          </TooltipDiv>
        </div>

        <div className="toggle-setting">
          <ToggleSwitch
            id="auto-ready"
            label={'Set me "ready" by default'}
            checked={defaultReadyState.value}
            onChange={setSignal(defaultReadyState)}
          />
          <TooltipDiv
            text='Automatically tells the server that you are ready for the next game/round, unless you explicitly announce yourself as "not ready" via the familiar "Ready"-button.'
            className="info"
          >
            <InfoIcon />
          </TooltipDiv>
        </div>
      </div>
    </div>
  );
};
