import React from 'react';
import { Composition } from 'remotion';
import { FPS, H, W } from './design/tokens';
import { Main } from './Main';
import { DURATION } from './lib/timeline';
import './design/fonts';

export const RemotionRoot: React.FC = () => (
    <Composition id="Main" component={Main} durationInFrames={DURATION} fps={FPS} width={W} height={H} />
);
