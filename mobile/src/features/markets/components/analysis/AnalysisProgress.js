import React from 'react';
import { View } from 'react-native';
import { T, Card, Row, Button, Icon } from '../../../../components/ui';

export default function AnalysisProgress({
  status,
  step,
  steps = [],
  error,
  onCancel,
}) {
  if (status === 'idle') return null;

  const completed = status === 'complete';
  const failed = status === 'error';

  return (
    <Card pad={12} style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Row gap={8}>
          <Icon
            name={completed ? 'check-circle' : failed ? 'alert-circle' : 'activity'}
            size={16}
          />
          <T v="h3">
            {completed
              ? 'Analysis complete'
              : failed
                ? 'Analysis stopped'
                : 'Analysing chart'}
          </T>
        </Row>

        {!completed && !failed ? (
          <Button small variant="ghost" label="Cancel" onPress={onCancel} />
        ) : null}
      </Row>

      {failed ? (
        <T v="small" muted>{error || 'The analysis could not be completed.'}</T>
      ) : (
        <View style={{ gap: 8 }}>
          {steps.map((label, index) => {
            const isDone = completed || index < step;
            const isCurrent = !completed && index === step;

            return (
              <Row key={label} gap={8} style={{ alignItems: 'center' }}>
                <Icon
                  name={isDone ? 'check-circle' : isCurrent ? 'loader' : 'circle'}
                  size={14}
                  color={isDone || isCurrent ? undefined : undefined}
                />
                <T
                  v="small"
                  muted={!isDone && !isCurrent}
                  style={{ flex: 1 }}
                >
                  {label}
                </T>
                {isCurrent ? <T v="caption" muted>Working</T> : null}
              </Row>
            );
          })}
        </View>
      )}
    </Card>
  );
}