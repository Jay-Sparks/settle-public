import React from 'react';
import { Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { Card } from '../ui/Card';
import {
  DEBT_HELP_LINKS,
  DEBT_HELP_INTRO,
} from '../copy/productPositioning';

/**
 * Plain-English explanation of how Settle's numbers are produced.
 * Designed for sceptical users and regulatory auditors: every figure the app
 * shows should be attributable to a short rule on this page.
 */

type Props = {
  onClose?: () => void;
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <Card style={{ marginBottom: theme.spacing.sm }}>
    <Text
      style={{
        fontSize: 17,
        fontWeight: '700',
        color: theme.colors.textPrimary,
        marginBottom: 6,
      }}
    >
      {title}
    </Text>
    <View>{children}</View>
  </Card>
);

const P: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Text
    style={{
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      lineHeight: 22,
      marginBottom: 6,
    }}
  >
    {children}
  </Text>
);

const Bullet: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <View style={{ flexDirection: 'row', marginBottom: 4 }}>
    <Text style={{ color: theme.colors.textSecondary, marginRight: 6 }}>•</Text>
    <Text
      style={{
        ...theme.typography.body,
        color: theme.colors.textSecondary,
        lineHeight: 22,
        flex: 1,
      }}
    >
      {children}
    </Text>
  </View>
);

export const MethodologyScreen: React.FC<Props> = ({ onClose }) => {
  return (
    <ScreenSafeArea tabScreen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: theme.spacing.lg }}
        keyboardShouldPersistTaps="handled"
      >
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          How Settle calculates
        </Text>
        <Text
          style={{
            ...theme.typography.body,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.md,
            lineHeight: 22,
          }}
        >
          Everything Settle shows is an illustrative model, not a forecast. This
          page explains the main numbers and where they come from, so you can
          pressure-test anything you see.
        </Text>

        <Section title="Payoff & debt-free estimate">
          <P>
            We simulate your debts month by month using the balances, APRs and
            minimum payments you enter.
          </P>
          <Bullet>
            Each month we charge interest at roughly APR ÷ 12 on the remaining
            balance.
          </Bullet>
          <Bullet>
            Minimum payments are applied first; anything extra you tell us about
            reduces principal.
          </Bullet>
          <Bullet>
            A simulation is capped to keep the app responsive — if your inputs
            imply a very long payoff we tell you rather than extrapolating.
          </Bullet>
        </Section>

        <Section title="Interest saved">
          <P>
            When you see “interest saved” we compare two runs of the same model:
            one paying only the minimums, one following the plan you’re looking
            at. The difference in total interest is the estimate.
          </P>
          <P>
            It is a model number, not cash back. Real savings depend on whether
            you actually make the extra payments, your lender’s policies, and
            any changes to your APR.
          </P>
        </Section>

        <Section title="0% balance transfer scenarios">
          <P>
            Three scenarios are modelled side-by-side so the best case is never
            shown alone:
          </P>
          <Bullet>
            <Text style={{ fontWeight: '700' }}>Ideal</Text> — you qualify, you
            transfer, and you clear the balance within the promo period.
          </Bullet>
          <Bullet>
            <Text style={{ fontWeight: '700' }}>Partial repayment</Text> — you
            don’t quite clear it and one more transfer is needed. Extra fees
            apply.
          </Bullet>
          <Bullet>
            <Text style={{ fontWeight: '700' }}>Stress case</Text> — no further
            0% offer is available, the remaining balance reverts to a standard
            APR, and fees accumulate.
          </Bullet>
          <P>
            Eligibility, credit limits and fees are set by card issuers and are
            subject to a credit check. Settle does not provide credit and never
            shares your data with a lender.
          </P>
        </Section>

        <Section title="Recurring extra payments and roundups">
          <P>
            Recurring extra is the amount you choose on Strategy beyond minimum
            payments. It is an input in the model — you decide what you can
            actually pay.
          </P>
          <P>
            “Roundups” are the difference between your outbound transactions and
            the nearest £1 on linked accounts. Roundups only count toward your
            debt when you apply them; they are not moved automatically.
          </P>
        </Section>

        <Section title="What Settle does not do">
          <Bullet>We don’t decide when, or whether, to actually pay a debt.</Bullet>
          <Bullet>We don’t share your data with a lender or broker.</Bullet>
          <Bullet>
            We don’t earn a commission on any refinance product shown — and if
            that ever changes, it will be disclosed on the card itself.
          </Bullet>
          <Bullet>
            We don’t provide regulated debt advice. For that, please speak to
            one of the free UK charities below.
          </Bullet>
        </Section>

        <Section title="Free UK debt help">
          <P>{DEBT_HELP_INTRO}</P>
          {DEBT_HELP_LINKS.map((l) => (
            <TouchableOpacity
              key={l.url}
              onPress={() => {
                void Linking.openURL(l.url);
              }}
              accessibilityRole="link"
              style={{ paddingVertical: 4 }}
            >
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.primary,
                  fontWeight: '600',
                }}
              >
                {l.label} ↗
              </Text>
            </TouchableOpacity>
          ))}
        </Section>

        {onClose ? (
          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            style={{
              alignSelf: 'center',
              marginTop: theme.spacing.sm,
            }}
          >
            <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
              Close
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </ScreenSafeArea>
  );
};
