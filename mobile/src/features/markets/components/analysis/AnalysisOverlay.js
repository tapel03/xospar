import React from 'react';
import { View } from 'react-native';
import { T, Card, Row, Button, Icon } from '../../../../components/ui';
import AnalysisProgress from './AnalysisProgress';
import AnalysisSummary from './AnalysisSummary';

export default function AnalysisOverlay({
  status,
  step,
  steps,
  analysis,
  commentary,
  commentaryError,
  error,
  decimals,
  visible,
  onClear,
  onCancel,
  onRunAgain,
  onToggleLive,
  live,
}) {
  if (!visible) return null;

  return (
    <View style={{ gap: 10 }}>
      <AnalysisProgress
        status={status}
        step={step}
        steps={steps}
        error={error}
        onCancel={onCancel}
      />

      {status === 'complete' && analysis ? (
        <>
          <Card pad={10}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Row gap={8}>
                <Icon name="activity" size={16} />
                <T v="h3">Live chart analysis</T>
              </Row>
              <T v="caption" muted>{live ? 'Live updates on' : 'Live updates off'}</T>
            </Row>

            <Row gap={8} style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <Button small variant="secondary" label="Analyse again" onPress={onRunAgain} />
              <Button
                small
                variant="secondary"
                label={live ? 'Pause live' : 'Resume live'}
                onPress={onToggleLive}
              />
              <Button small variant="ghost" label="Clear" onPress={onClear} />
            </Row>
          </Card>

          <AnalysisSummary
            analysis={analysis}
            commentary={commentary}
            commentaryError={commentaryError}
            decimals={decimals}
          />
        </>
      ) : null}

      {status === 'error' ? (
        <Card pad={10}>
          <Row gap={8} style={{ alignItems: 'center' }}>
            <Icon name="alert-circle" size={16} />
            <T v="small" style={{ flex: 1 }}>{error}</T>
          </Row>
          <Button small variant="secondary" label="Try again" onPress={onRunAgain} />
        </Card>
      ) : null}
    </View>
  );
}