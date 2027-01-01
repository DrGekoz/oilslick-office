import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_TERMINAL_SETTINGS, sanitizeTerminalSettings, applyTheme} from './settings.mjs';

test('terminal defaults and invalid values',()=>{
  assert.deepEqual(sanitizeTerminalSettings(null),DEFAULT_TERMINAL_SETTINGS);
  assert.deepEqual(sanitizeTerminalSettings({fontSize:'bad',lineHeight:null,cursorStyle:'invalid',cursorBlink:'yes',opacity:NaN,theme:'invalid'}),DEFAULT_TERMINAL_SETTINGS);
});
test('terminal values clamp to supported ranges',()=>{
  assert.deepEqual(sanitizeTerminalSettings({fontSize:100,lineHeight:0,cursorStyle:'bar',cursorBlink:false,opacity:0,theme:'light'}),{fontSize:24,lineHeight:1,cursorStyle:'bar',cursorBlink:false,opacity:.5,theme:'light'});
});
test('theme sets light class and resets to dark',()=>{
  const classes=new Set();const root={classList:{toggle(name,on){on?classes.add(name):classes.delete(name);}}};
  assert.equal(applyTheme(root,'light'),'light');assert.equal(classes.has('theme-light'),true);
  assert.equal(applyTheme(root,'bad'),'dark');assert.equal(classes.has('theme-light'),false);
});
