import React from 'react';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import {HomeShowcaseView} from './HomeShowcaseView';
export {HomeShowcaseView} from './HomeShowcaseView';
export default function ManagedHomeShowcase({arabic=false}) {
 const {classicEligible:qaLive}=useClassicLiveEligibility();
 const {items}=useDisplayLocation('home.explore');
 return <HomeShowcaseView items={items} arabic={arabic} qaLive={qaLive}/>;
}
