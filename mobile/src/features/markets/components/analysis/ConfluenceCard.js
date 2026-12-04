import React from 'react';
import { View } from 'react-native';
import { T, Card, Row, Icon } from '../../../../components/ui';

export default function ConfluenceCard({ confluences }) {
  if (!confluences) return null;

  return (
    <Card pad={12} style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="h3">Confluence checklist</T>
        <T v="h3" mono>
          {confluences.score}/{confluences.maximum}
        </T>
      </Row>

      <T v="caption" muted>
        Checklist alignment, not a probability of winning.
      </T>

      {confluences.conditions.map((condition) => (
        <Row key={condition.key} gap={8} style={{ alignItems: 'flex-start' }}>
          <Icon
            name={condition.active ? 'check-circle' : 'circle'}
            size={15}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="small">{condition.label}</T>
            {condition.detail ? (
              <T v="caption" muted>{condition.detail}</T>
            ) : null}
          </View>
          <T v="caption" mono muted>
            {condition.points}/{condition.active ? condition.points : 0}
          </T>
        </Row>
      ))}

      <T v="caption" muted>{confluences.explanation}</T>
    </Card>
  );
}