import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import type { BookshelfSummary } from '@/data/story-repository';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { getInitialSelectedBookshelfIds } from './readers-helpers';

import {
  ReaderAccessMessage,
  ReaderActionButton,
  ReaderCard,
  ReaderNotice,
  ReaderPageHeading,
  ReaderSectionHeading,
  ReadersPage,
  readersUiStyles as ui,
  type ReadersAccess,
} from './readers-ui';

export function InviteReaderScreen({
  access,
  available,
  bookshelves,
  initialBookshelfId,
  initialEmail,
  initialDisplayName,
  loadingBookshelves,
  bookshelfError,
  onBack,
  onRetryBookshelves,
  onSend,
}: {
  access: ReadersAccess;
  available: boolean;
  bookshelves: BookshelfSummary[];
  initialBookshelfId: string;
  initialEmail?: string;
  initialDisplayName?: string;
  loadingBookshelves: boolean;
  bookshelfError?: string;
  onBack: () => void;
  onRetryBookshelves: () => void;
  onSend: (input: { email: string; displayName?: string; bookshelfIds: string[] }) => Promise<void>;
}) {
  const [name, setName] = useState(initialDisplayName ?? '');
  const [email, setEmail] = useState(initialEmail ?? '');
  const [selectedBookshelfOverride, setSelectedBookshelfOverride] = useState<string[]>();
  const [attemptedSend, setAttemptedSend] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const ownedBookshelfIds = bookshelves.map((shelf) => shelf.id);
  const selectedBookshelves = selectedBookshelfOverride ?? getInitialSelectedBookshelfIds(initialBookshelfId, ownedBookshelfIds);

  const normalizedEmail = email.trim().toLowerCase();
  const emailError = attemptedSend
    ? normalizedEmail.length === 0
      ? 'Enter an email address.'
      : !isValidEmail(normalizedEmail)
        ? 'Enter a valid email address.'
        : undefined
    : undefined;
  const bookshelvesError = attemptedSend && selectedBookshelves.length === 0
    ? 'Choose at least one Bookshelf.'
    : undefined;

  function toggleBookshelf(bookshelfId: string) {
    setSelectedBookshelfOverride((current) => {
      const selected = current ?? selectedBookshelves;
      return selected.includes(bookshelfId)
        ? selected.filter((id) => id !== bookshelfId)
        : [...selected, bookshelfId];
    });
  }

  async function sendInvitation() {
    setAttemptedSend(true);
    setError('');
    if (!normalizedEmail || !isValidEmail(normalizedEmail) || !selectedBookshelves.length || !available || sending) return;

    setSending(true);
    try {
      await onSend({
        email: normalizedEmail,
        ...(name.trim() ? { displayName: name.trim() } : {}),
        bookshelfIds: selectedBookshelves,
      });
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message
        : 'We couldn’t send this invitation. No access was changed. Try again.');
    } finally {
      setSending(false);
    }
  }

  if (access !== 'parent') {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Invite a Reader" subtitle="Choose who can add Stories to this Bookshelf." />
        <ReaderAccessMessage access={access} onBack={onBack} />
      </ReadersPage>
    );
  }

  if (sent) {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Invitation sent" subtitle="Your Reader has seven days to accept." />
        <ReaderCard>
          <ThemedText type="subtitle" accessibilityRole="header" style={ui.cardTitle}>
            We invited {normalizedEmail}
          </ThemedText>
          <ThemedText>They can add Stories after signing in with this email address and accepting the invitation.</ThemedText>
          <ReaderActionButton label="Back to Readers" variant="primary" onPress={onBack} />
        </ReaderCard>
      </ReadersPage>
    );
  }

  if (!available) {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Invite a Reader" subtitle="Choose who can add Stories to this Bookshelf." />
        <ReaderNotice tone="error">
          Readers need the hosted preview. In local mode, invitations are not available.
        </ReaderNotice>
        <ReaderActionButton label="Back to Readers" variant="outline" onPress={onBack} />
      </ReadersPage>
    );
  }

  const initialShelf = bookshelves.find((shelf) => shelf.id === initialBookshelfId);
  const childName = initialShelf?.childName;
  const firstShelfName = initialShelf?.name ?? 'this Bookshelf';

  return (
    <ReadersPage>
      <ReaderPageHeading
        title={childName ? `Invite a loved one to read a Story to ${childName}` : 'Invite a Reader'}
        subtitle={childName ? `Add someone special to ${childName}’s Bookshelf.` : `Invite a loved one to read a Story to ${firstShelfName.replace(/’s Bookshelf$/, '')}.`}
      />

      {bookshelfError ? (
        <ReaderCard>
          <ThemedText>{bookshelfError}</ThemedText>
          <ReaderActionButton label="Try Again" variant="outline" onPress={onRetryBookshelves} disabled={loadingBookshelves} />
        </ReaderCard>
      ) : loadingBookshelves ? (
        <ReaderCard><ThemedText accessibilityLiveRegion="polite">Loading your Bookshelves…</ThemedText></ReaderCard>
      ) : bookshelves.length === 0 ? (
        <ReaderCard>
          <ThemedText type="subtitle" accessibilityRole="header" style={ui.cardTitle}>No Bookshelves available</ThemedText>
          <ThemedText>Only a Parent can invite Readers to a Bookshelf they own.</ThemedText>
          <ReaderActionButton label="Back to Readers" variant="outline" onPress={onBack} />
        </ReaderCard>
      ) : (
        <>
          <ReaderNotice>
            Invitations expire after seven days. Readers must accept using the email address you enter here.
          </ReaderNotice>

          <ReaderCard>
            <View style={ui.fieldGroup}>
              <ThemedText type="smallBold" style={ui.fieldLabel}>Name (optional)</ThemedText>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Reader’s name"
                placeholderTextColor={Palette.muted}
                accessibilityLabel="Reader’s name, optional"
                accessibilityHint="Enter the name to show in the invitation"
                returnKeyType="next"
                editable={!sending}
                style={ui.textInput}
                testID="reader-name"
              />
            </View>

            <View style={ui.fieldGroup}>
              <ThemedText type="smallBold" style={ui.fieldLabel}>Email address</ThemedText>
              <TextInput
                value={email}
                onChangeText={(value) => { setEmail(value); setSent(false); }}
                placeholder="name@example.com"
                placeholderTextColor={Palette.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Email address, required"
                accessibilityHint={emailError ?? 'Enter the email address where the invitation will be sent'}
                aria-invalid={!!emailError}
                editable={!sending}
                style={[ui.textInput, emailError && ui.textInputInvalid]}
                testID="reader-email"
              />
              {emailError && (
                <ThemedText accessibilityLiveRegion="polite" style={ui.fieldError} testID="reader-email-error">
                  {emailError}
                </ThemedText>
              )}
            </View>
          </ReaderCard>

          <View style={ui.section}>
            <ReaderSectionHeading>Which Bookshelves?</ReaderSectionHeading>
            <ThemedText themeColor="textSecondary">Choose at least one Bookshelf. This Bookshelf is selected to start.</ThemedText>
            {bookshelves.length > 1 && (
              <ReaderActionButton
                label={selectedBookshelves.length === bookshelves.length ? 'Clear selection' : 'Select All'}
                variant="outline"
                disabled={sending}
                onPress={() => setSelectedBookshelfOverride(selectedBookshelves.length === bookshelves.length ? [] : bookshelves.map((shelf) => shelf.id))}
                testID="reader-bookshelves-select-all"
              />
            )}
            <View style={ui.checkboxList}>
              {bookshelves.map((bookshelf) => {
                const checked = selectedBookshelves.includes(bookshelf.id);
                return (
                  <Pressable
                    key={bookshelf.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={bookshelf.name}
                    accessibilityHint="Choose whether this Bookshelf is included in the invitation"
                    accessibilityState={{ checked }}
                    aria-checked={checked}
                    disabled={sending}
                    onPress={() => toggleBookshelf(bookshelf.id)}
                    style={({ pressed }) => [ui.checkbox, checked && ui.checkboxSelected, pressed && { opacity: 0.75 }]}
                    testID={`reader-bookshelf-${bookshelf.id}`}>
                    <View style={[ui.checkboxBox, checked && ui.checkboxBoxSelected]}>
                      {checked && <View style={ui.checkmark} />}
                    </View>
                    <ThemedText type="smallBold" style={ui.checkboxLabel}>{bookshelf.name}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
            {bookshelvesError && (
              <ThemedText accessibilityLiveRegion="polite" style={ui.fieldError} testID="reader-bookshelf-error">
                {bookshelvesError}
              </ThemedText>
            )}
          </View>

          {error && <ReaderNotice tone="error">{error}</ReaderNotice>}

          <View style={ui.actionRow}>
            <ReaderActionButton testID="invite-back" label="Back" variant="outline" onPress={onBack} disabled={sending} />
            <ReaderActionButton
              label={sending ? 'Sending…' : 'Send Invitation'}
              variant="primary"
              onPress={() => void sendInvitation()}
              disabled={!available || sending || loadingBookshelves || !!bookshelfError || bookshelves.length === 0}
              busy={sending}
              accessibilityHint="Send an email invitation to add Stories to the selected Bookshelves"
              testID="send-reader-invitation"
            />
          </View>
        </>
      )}
    </ReadersPage>
  );
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
