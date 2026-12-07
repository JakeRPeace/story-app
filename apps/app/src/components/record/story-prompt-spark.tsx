import { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import {
  fetchStoryPromptIdeas,
  normalizeStoryPromptTopicInput,
  storyPromptDisclosure,
  STORY_PROMPT_GEMINI_DISCLOSURE,
  STORY_PROMPT_LOCAL_DISCLOSURE,
  STORY_PROMPT_THEMES,
  STORY_PROMPT_TOPIC_MAX_LENGTH,
  StoryPromptsUnavailableError,
  type StoryPromptIdea,
  type StoryPromptTheme,
} from '@/data/story-prompts';

type SparkIdea = StoryPromptIdea & { id: string };

/**
 * Optional Gemini-powered prompt helper for the Tell a Story step.
 * Intentionally does not accept childName or family metadata so only a mood
 * and optional general keyword ever leave the device.
 */
export function StoryPromptSpark({
  selectedPrompt,
  onSelectIdea,
}: {
  selectedPrompt?: string;
  onSelectIdea: (idea: StoryPromptIdea) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [theme, setTheme] = useState<StoryPromptTheme>('memories');
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [ideas, setIdeas] = useState<SparkIdea[]>([]);
  const [ideaSource, setIdeaSource] = useState<'gemini' | 'local-preview'>();
  const requestIdRef = useRef(0);

  async function handleGenerate() {
    Keyboard.dismiss();
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setLoading(true);
    setErrorMessage(undefined);
    try {
      const result = await fetchStoryPromptIdeas({ theme, topic });
      if (requestIdRef.current !== requestId) return;
      setIdeas(result.ideas.map((idea, index) => ({
        ...idea,
        id: `idea-${requestId}-${index}`,
      })));
      setIdeaSource(result.source);
    } catch (error) {
      if (requestIdRef.current !== requestId) return;
      setErrorMessage(
        error instanceof StoryPromptsUnavailableError
          ? error.message
          : 'We couldn’t load story ideas right now. You can still choose a prompt above or tell your own story.',
      );
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <ThemedText type="subtitle" accessibilityRole="header">Need a story idea?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Pick a mood and an optional keyword for fresh personal story prompts.
          </ThemedText>
        </View>
        <PlayerButton
          label={expanded ? 'Hide ideas' : 'Spark ideas'}
          testID="toggle-story-prompt-spark"
          variant="tertiary"
          onPress={() => setExpanded((current) => !current)}
        />
      </View>

      {expanded && (
        <View style={styles.body}>
          <ThemedText type="small" themeColor="textSecondary" testID="story-prompt-source-note">
            {ideaSource === 'local-preview'
              ? STORY_PROMPT_LOCAL_DISCLOSURE
              : ideaSource === 'gemini'
                ? STORY_PROMPT_GEMINI_DISCLOSURE
                : storyPromptDisclosure()}
          </ThemedText>
          <View style={styles.section}>
            <ThemedText type="smallBold">Choose a mood</ThemedText>
            <View
              style={styles.themeList}
              accessibilityRole="radiogroup"
              accessibilityLabel="Story mood">
              {STORY_PROMPT_THEMES.map((option) => {
                const selected = option.value === theme;
                return (
                  <Pressable
                    key={option.value}
                    testID={`story-prompt-theme-${option.value}`}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setTheme(option.value)}
                    style={({ pressed }) => [
                      styles.themeChip,
                      selected && styles.themeChipSelected,
                      pressed && styles.pressed,
                    ]}>
                    <ThemedText
                      type="smallBold"
                      style={selected ? styles.themeChipTextSelected : styles.themeChipText}>
                      {option.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold">Topic keyword (optional)</ThemedText>
            <TextInput
              testID="story-prompt-topic-input"
              accessibilityLabel="Optional topic keyword for story ideas"
              value={topic}
              onChangeText={(value) => setTopic(normalizeStoryPromptTopicInput(value))}
              editable={!loading}
              maxLength={STORY_PROMPT_TOPIC_MAX_LENGTH}
              placeholder="e.g. fishing, baking, rainy days"
              placeholderTextColor={Palette.muted}
              returnKeyType={Platform.OS === 'web' ? undefined : 'done'}
              enterKeyHint="done"
              onSubmitEditing={() => void handleGenerate()}
              style={styles.input}
              selectionColor={Palette.sageButton}
            />
            <ThemedText type="small" themeColor="textSecondary">
              Keep it to a general word — no names or personal details needed.
            </ThemedText>
          </View>

          <View style={styles.generateRow}>
            <PlayerButton
              label={loading ? 'Thinking of ideas…' : ideas.length > 0 ? 'Try new ideas' : 'Get story ideas'}
              testID="generate-story-prompts"
              variant="onMediaSecondary"
              disabled={loading}
              onPress={() => void handleGenerate()}
            />
          </View>

          {errorMessage && (
            <View style={styles.errorBanner} accessibilityLiveRegion="polite">
              <ThemedText type="small" style={styles.errorText} testID="story-prompt-error">
                {errorMessage}
              </ThemedText>
            </View>
          )}

          {ideas.length > 0 && (
            <View
              style={styles.ideasList}
              accessibilityRole="radiogroup"
              accessibilityLabel="Suggested personal story prompts">
              {ideas.map((idea, index) => {
                const selected = selectedPrompt === idea.prompt;
                return (
                  <Pressable
                    key={idea.id}
                    testID={`story-prompt-idea-${index}`}
                    accessibilityRole="radio"
                    accessibilityLabel={`${idea.prompt}. Talking points: ${idea.talkingPoints.join(', ')}`}
                    accessibilityState={{ checked: selected }}
                    onPress={() => onSelectIdea(idea)}
                    style={({ pressed }) => [
                      styles.ideaCard,
                      selected && styles.ideaCardSelected,
                      pressed && styles.pressed,
                    ]}>
                    <View style={styles.ideaTopRow}>
                      <ThemedText style={styles.ideaPrompt}>
                        {idea.prompt}
                      </ThemedText>
                      <View
                        style={[styles.radio, selected && styles.radioSelected]}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants">
                        {selected && <View style={styles.radioDot} />}
                      </View>
                    </View>
                    <View style={styles.talkingPoints}>
                      {idea.talkingPoints.map((point, pointIndex) => (
                        <ThemedText key={`${idea.id}-point-${pointIndex}`} type="small" themeColor="textSecondary">
                          {`• ${point}`}
                        </ThemedText>
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SpacingScale.md,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.xl,
    backgroundColor: Palette.card,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.sm,
  },
  headerCopy: {
    flex: 1,
    minWidth: 180,
    gap: SpacingScale.xs,
  },
  body: {
    gap: SpacingScale.md,
    paddingTop: SpacingScale.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.cardBorder,
  },
  section: {
    gap: SpacingScale.xs,
  },
  themeList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SpacingScale.sm,
    paddingTop: SpacingScale.xs,
  },
  themeChip: {
    minHeight: SpacingScale.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    backgroundColor: Palette.paper,
  },
  themeChipSelected: {
    borderColor: Palette.sageButton,
    borderWidth: 2,
    backgroundColor: Palette.green,
  },
  themeChipText: {
    color: Palette.ink,
  },
  themeChipTextSelected: {
    color: Palette.greenText,
  },
  input: {
    minHeight: SpacingScale.touchTarget,
    paddingHorizontal: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.paper,
    color: Palette.ink,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  generateRow: {
    alignItems: 'flex-start',
  },
  errorBanner: {
    padding: SpacingScale.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.rose,
    backgroundColor: Palette.notice,
  },
  errorText: {
    color: Palette.error,
  },
  ideasList: {
    gap: SpacingScale.sm,
  },
  ideaCard: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.lg,
    backgroundColor: Palette.paper,
  },
  ideaCardSelected: {
    borderColor: Palette.sageButton,
    borderWidth: 2,
    backgroundColor: Palette.green,
  },
  ideaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.md,
  },
  ideaPrompt: {
    flex: 1,
    fontFamily: FontFamily.bodySemiBold,
  },
  talkingPoints: {
    gap: SpacingScale.xs,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: Radii.pill,
    borderWidth: 2,
    borderColor: Palette.muted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioSelected: {
    borderColor: Palette.sageButton,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: Radii.pill,
    backgroundColor: Palette.sageButton,
  },
  pressed: {
    opacity: 0.72,
  },
});
