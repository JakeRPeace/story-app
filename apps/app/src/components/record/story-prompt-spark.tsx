import { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { PlayerButton } from '@/components/player/player-buttons';
import { ThemedText } from '@/components/themed-text';
import { StoryReveal } from '@/components/ui/motion';
import { FontFamily, Palette, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';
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
        <GardenArtwork variant="choice-lantern" style={styles.headerArt} />
        <View style={styles.headerCopy}>
          <ThemedText type="subtitle" accessibilityRole="header">Need a story idea?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Pick a mood and an optional keyword for fresh personal story prompts.
          </ThemedText>
        </View>
        <PlayerButton
          label={expanded ? 'Hide ideas' : 'Spark ideas'}
          testID="toggle-story-prompt-spark"
          variant={expanded ? 'tertiary' : 'onMediaSecondary'}
          onPress={() => setExpanded((current) => !current)}
        />
      </View>

      {expanded && (
        <StoryReveal distance={6} duration={240} style={styles.body}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.sourceNote} testID="story-prompt-source-note">
            {ideaSource === 'local-preview'
              ? STORY_PROMPT_LOCAL_DISCLOSURE
              : ideaSource === 'gemini'
                ? STORY_PROMPT_GEMINI_DISCLOSURE
                : storyPromptDisclosure()}
          </ThemedText>
          <View style={styles.section}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>Choose a mood</ThemedText>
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
            <ThemedText type="smallBold" style={styles.sectionLabel}>Topic keyword (optional)</ThemedText>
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
              selectionColor={Palette.moss}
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
            <View style={styles.errorBanner} accessibilityRole="alert">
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
                    style={({ pressed }) => [pressed && styles.pressed]}>
                    <StoryReveal
                      delay={Math.min(index * 45, 180)}
                      distance={8}
                      duration={260}
                      style={[styles.ideaCard, selected && styles.ideaCardSelected]}>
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
                          <ThemedText key={`${idea.id}-point-${pointIndex}`} type="small" style={styles.talkingPointText}>
                            {`• ${point}`}
                          </ThemedText>
                        ))}
                      </View>
                    </StoryReveal>
                  </Pressable>
                );
              })}
            </View>
          )}
        </StoryReveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...Tactile?.bookplateCard,
    backgroundColor: Palette.vellum,
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.md,
  },
  headerArt: {
    width: 52,
    height: 44,
  },
  headerCopy: {
    flex: 1,
    minWidth: 168,
    gap: 2,
  },
  body: {
    gap: SpacingScale.md + 2,
    paddingTop: SpacingScale.md,
    borderTopWidth: 1,
    borderTopColor: Palette.hairline,
  },
  section: {
    gap: SpacingScale.xs + 2,
  },
  sectionLabel: {
    color: Palette.inkStrong,
  },
  themeList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SpacingScale.sm,
    paddingTop: 2,
  },
  themeChip: {
    minHeight: SpacingScale.touchTarget,
    justifyContent: 'center',
    paddingHorizontal: SpacingScale.md + 2,
    paddingVertical: SpacingScale.xs + 2,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.bevelEdge,
    backgroundColor: Palette.card,
    ...Shadows?.vellumButton,
  },
  themeChipSelected: {
    borderColor: Palette.moss,
    borderBottomColor: Palette.mossBorder,
    borderWidth: 1.5,
    backgroundColor: Palette.meadowTint,
  },
  themeChipText: {
    color: Palette.ink,
  },
  themeChipTextSelected: {
    color: Palette.meadowInk,
  },
  input: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  generateRow: {
    alignItems: 'flex-start',
  },
  errorBanner: {
    paddingVertical: SpacingScale.sm + 2,
    paddingHorizontal: SpacingScale.md,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.errorRule,
    borderLeftWidth: 3.5,
    borderLeftColor: Palette.errorInk,
    backgroundColor: Palette.errorTint,
  },
  errorText: {
    color: Palette.errorInk,
    fontFamily: FontFamily.bodyMedium,
  },
  ideasList: {
    gap: SpacingScale.sm + 2,
  },
  ideaCard: {
    ...Tactile?.bookplateCard,
    gap: SpacingScale.sm,
    padding: SpacingScale.md + 2,
    backgroundColor: Palette.card,
  },
  ideaCardSelected: {
    borderColor: Palette.moss,
    borderBottomColor: Palette.moss,
    borderWidth: 2,
    backgroundColor: Palette.meadowTint,
  },
  ideaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.md,
  },
  ideaPrompt: {
    flex: 1,
    color: Palette.leaf,
    fontFamily: FontFamily.bodySemiBold,
  },
  talkingPoints: {
    gap: SpacingScale.xs,
    paddingLeft: SpacingScale.md,
    borderLeftWidth: 2.5,
    borderLeftColor: Palette.chestnut,
  },
  talkingPointText: {
    color: Palette.muted,
    fontFamily: FontFamily.bodyItalic,
  },
  sourceNote: {
    paddingTop: SpacingScale.xs,
    fontFamily: FontFamily.bodyItalic,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Palette.bevelStrong,
    backgroundColor: Palette.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioSelected: {
    borderColor: Palette.moss,
  },
  radioDot: {
    width: 11,
    height: 11,
    borderRadius: Radii.pill,
    backgroundColor: Palette.moss,
  },
  pressed: {
    transform: [{ translateY: 1 }],
    opacity: 0.9,
  },
});
