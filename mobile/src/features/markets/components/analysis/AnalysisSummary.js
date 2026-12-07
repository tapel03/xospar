 import React from 'react';
 import { View } from 'react-native';
 import { T, Card, Row, Divider } from '../../../../components/ui';
 import ConfluenceCard from './ConfluenceCard';
 
 function formatPrice(value, decimals = 5) {
   if (!Number.isFinite(value)) return '—';
 
   return value.toLocaleString('en-US', {
     minimumFractionDigits: 0,
     maximumFractionDigits: decimals,
   });
 }
 
 function trendLabel(trend) {
   if (trend === 'bullish') return 'Bullish';
   if (trend === 'bearish') return 'Bearish';
   if (trend === 'range') return 'Ranging';
   return 'Unclear';
 }
 
 export default function AnalysisSummary({
   analysis,
   commentary,
   commentaryError,
   decimals = 5,
 }) {
   if (!analysis?.ready) return null;
 
   const risk = analysis.risk;
   const invalidation = analysis.invalidation;
 
   return (
     <View style={{ gap: 10 }}>
       <Card pad={12} style={{ gap: 10 }}>
         <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
           <T v="h3">Market structure</T>
           <T v="h3">{trendLabel(analysis.trend)}</T>
         </Row>
 
         {analysis.mtf ? (
           <>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Weekly bias</T>
               <T mono>{trendLabel(analysis.mtf.weekly)}</T>
             </Row>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Daily bias</T>
               <T mono>{trendLabel(analysis.mtf.daily)}</T>
             </Row>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Weekly / daily zones</T>
               <T mono>{analysis.mtf.zones.length}</T>
             </Row>
           </>
         ) : null}
 
         <Row style={{ justifyContent: 'space-between' }}>
           <T v="caption" muted>Current price</T>
           <T mono>{formatPrice(analysis.currentPrice, decimals)}</T>
         </Row>
 
         <Row style={{ justifyContent: 'space-between' }}>
           <T v="caption" muted>Confirmed swing highs</T>
           <T mono>{analysis.swings.highs.length}</T>
         </Row>
 
         <Row style={{ justifyContent: 'space-between' }}>
           <T v="caption" muted>Confirmed swing lows</T>
           <T mono>{analysis.swings.lows.length}</T>
         </Row>
 
         <Row style={{ justifyContent: 'space-between' }}>
           <T v="caption" muted>Analysis completeness</T>
           <T mono>{analysis.confidence.completeness}% · {analysis.confidence.level}</T>
         </Row>
 
         {analysis.confidence.reasons.map((reason) => (
           <T key={reason} v="caption" muted>{reason}</T>
         ))}
 
         <Divider />
 
         <T v="h3">Pullback</T>
         <T v="small">{analysis.pullbacks.status.replace(/_/g, ' ')}</T>
         <T v="caption" muted>{analysis.pullbacks.explanation}</T>
 
         <Divider />
 
         <T v="h3">Structural invalidation</T>
         {invalidation ? (
           <>
             <T mono>{formatPrice(invalidation.price, decimals)}</T>
             <T v="caption" muted>{invalidation.label}</T>
           </>
         ) : (
           <T v="small" muted>No directional invalidation level is confirmed.</T>
         )}
 
         <Divider />
 
         <T v="h3">Risk calculation</T>
         {risk?.available ? (
           <>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Risk percentage</T>
               <T mono>{risk.riskPct.toFixed(2)}%</T>
             </Row>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Monetary risk</T>
               <T mono>{risk.riskAmount.toFixed(2)}</T>
             </Row>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Entry reference</T>
               <T mono>{formatPrice(risk.entry, decimals)}</T>
             </Row>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Stop reference</T>
               <T mono>{formatPrice(risk.invalidation, decimals)}</T>
             </Row>
             <Row style={{ justifyContent: 'space-between' }}>
               <T v="caption" muted>Stop distance</T>
               <T mono>{formatPrice(risk.stopDistance, decimals)}</T>
             </Row>
             {risk.positionSizeAvailable ? (
               <Row style={{ justifyContent: 'space-between' }}>
                 <T v="caption" muted>Estimated position size</T>
                 <T mono>{risk.positionSize.toFixed(4)}</T>
               </Row>
             ) : (
               <T v="caption" muted>
                 Position size is not estimated because instrument value specifications are unavailable.
               </T>
             )}
             <T v="caption" muted>{risk.note}</T>
           </>
         ) : (
           <T v="small" muted>{risk?.reason || 'Risk data is unavailable.'}</T>
         )}
       </Card>
 
       <ConfluenceCard confluences={analysis.confluences} />
 
       <Card pad={12} style={{ gap: 8 }}>
         <T v="h3">AI mentor commentary</T>
         {commentary ? (
           <T>{commentary}</T>
         ) : (
           <T v="small" muted>Waiting for AI commentary.</T>
         )}
         {commentaryError ? (
           <T v="caption" muted>
             AI commentary unavailable. The deterministic chart analysis remains available.
           </T>
         ) : null}
       </Card>
     </View>
   );
 }