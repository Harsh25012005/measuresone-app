import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { AiOrb } from '../../components/ds/AiAssistant';
import { DSButton } from '../../components/ds/Button';
import { DSInput } from '../../components/ds/Input';
import { DSFormScreen } from '../../components/ds/Screen';
import { IconCheck } from '../../components/ds/icons';
import { useToast } from '../../components/ui';
import { useShop } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { primary, status, typography } from '../../constants/tokens';
import type { DashboardScreenProps } from '../../navigation/types';

const f = typography.family;
const MIN_LENGTH = 3;
const MAX_LENGTH = 2000;

/**
 * Stand-in for the AI Assistant while it isn't ready: says it's coming and lets the owner tell us
 * what they want it to do. Requests are saved to `ai_assistant_requests` (one row per submission).
 * The full assistant lives in AIOrderAssistantScreen and is switched back on in DashboardNavigator.
 */
export default function AIComingSoonScreen({ navigation }: DashboardScreenProps<'AIOrderAssistant'>) {
  const { t } = useTranslation('dashboard');
  const { colors, scheme } = useTheme();
  const shop = useShop();
  const showToast = useToast();
  const dark = scheme === 'dark';

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    const text = message.trim();
    if (text.length < MIN_LENGTH) {
      setError(t('aiComingSoon.errorShort'));
      return;
    }
    setError('');
    setSending(true);
    try {
      const { error: insertError } = await supabase.from('ai_assistant_requests').insert({ shop_id: shop.id, message: text });
      if (insertError) throw insertError;
      setSent(true);
      setMessage('');
    } catch {
      showToast(t('aiComingSoon.errorSend'), 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <DSFormScreen title={t('aiComingSoon.title')} onBack={() => navigation.goBack()}>
      {/* what's coming */}
      <Animated.View
        entering={FadeInDown.duration(300)}
        style={{ borderRadius: 28, backgroundColor: '#0D0D0D', borderWidth: 1, borderColor: '#262626', paddingHorizontal: 24, paddingVertical: 28, alignItems: 'center', gap: 14 }}
      >
        <AiOrb size={96} />
        <View style={{ borderRadius: 9999, backgroundColor: primary[600], paddingHorizontal: 14, paddingVertical: 6 }}>
          <Text style={{ fontFamily: f.semibold, fontSize: 12, color: '#FFFFFF', letterSpacing: 0.4 }}>{t('aiComingSoon.badge')}</Text>
        </View>
        <Text style={{ fontFamily: f.bold, fontSize: 22, lineHeight: 32, color: '#FFFFFF', textAlign: 'center' }}>{t('aiComingSoon.heading')}</Text>
        <Text style={{ fontFamily: f.regular, fontSize: 14, lineHeight: 22, color: '#A8A8A8', textAlign: 'center' }}>{t('aiComingSoon.description')}</Text>
      </Animated.View>

      {/* tell us what you want */}
      {sent ? (
        <Animated.View
          entering={FadeInDown.duration(260)}
          style={{ borderRadius: 24, borderWidth: 1, borderColor: dark ? '#262626' : colors.borderDefault, backgroundColor: colors.bgSurface, padding: 20, alignItems: 'center', gap: 12 }}
        >
          <View style={{ width: 56, height: 56, borderRadius: 9999, backgroundColor: dark ? '#0F2E1C' : status.success[100], alignItems: 'center', justifyContent: 'center' }}>
            <IconCheck size={28} color={status.success[600]} strokeWidth={2.4} />
          </View>
          <Text style={{ fontFamily: f.semibold, fontSize: 16, lineHeight: 24, color: colors.textPrimary, textAlign: 'center' }}>{t('aiComingSoon.success')}</Text>
          <DSButton title={t('aiComingSoon.sendAnother')} variant="link" size="sm" onPress={() => setSent(false)} />
        </Animated.View>
      ) : (
        <Animated.View entering={FadeInDown.delay(80).duration(300)} style={{ gap: 14 }}>
          <Text style={{ fontFamily: f.bold, fontSize: 18, lineHeight: 26, color: colors.textPrimary }}>{t('aiComingSoon.formTitle')}</Text>
          <DSInput
            kind="textarea"
            label={t('aiComingSoon.label')}
            placeholder={t('aiComingSoon.placeholder')}
            value={message}
            onChangeText={(v) => {
              setMessage(v.slice(0, MAX_LENGTH));
              setError('');
            }}
            error={error || undefined}
          />
          <DSButton title={t('aiComingSoon.submit')} size="lg" fullWidth onPress={submit} loading={sending} />
        </Animated.View>
      )}
    </DSFormScreen>
  );
}
