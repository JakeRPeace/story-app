import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';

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

type BookshelfOption = { id: string; name: string };
type InvitationPreview = { name: string; email: string; bookshelves: string[] };

const bookshelfOptions: BookshelfOption[] = [
  { id: 'current', name: 'This Bookshelf' },
  { id: 'test-child-b', name: "Test Child B's Bookshelf" },
];

export function InviteReaderScreen({ access, onBack }: { access: ReadersAccess; onBack: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedBookshelves, setSelectedBookshelves] = useState<string[]>(['current']);
  const [attemptedPreview, setAttemptedPreview] = useState(false);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);

  const normalizedEmail = email.trim();
  const emailError = attemptedPreview
    ? normalizedEmail.length === 0
      ? 'Enter an email address.'
      : !isValidEmail(normalizedEmail)
        ? 'Enter a valid email address.'
        : undefined
    : undefined;
  const bookshelvesError = attemptedPreview && selectedBookshelves.length === 0
    ? 'Choose at least one Bookshelf.'
    : undefined;

  function toggleBookshelf(bookshelfId: string) {
    setSelectedBookshelves((current) => current.includes(bookshelfId)
      ? current.filter((id) => id !== bookshelfId)
      : [...current, bookshelfId]);
  }

  function showInvitationPreview() {
    setAttemptedPreview(true);
    if (!normalizedEmail || !isValidEmail(normalizedEmail) || selectedBookshelves.length === 0) return;

    setPreview({
      name: name.trim(),
      email: normalizedEmail,
      bookshelves: bookshelfOptions.filter((bookshelf) => selectedBookshelves.includes(bookshelf.id)).map((bookshelf) => bookshelf.name),
    });
  }

  if (access !== 'parent') {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Invite a Reader" subtitle="Choose who can add Stories to this Bookshelf." />
        <ReaderAccessMessage access={access} onBack={onBack} />
      </ReadersPage>
    );
  }

  if (preview) {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Invitation preview" subtitle="Review the details for this example invitation." />
        <ReaderNotice>
          Preview only. Nothing is saved, no email was sent, and no Bookshelf access was granted.
        </ReaderNotice>
        <ReaderCard>
          {preview.name ? (
            <View style={ui.cardContent}>
              <ThemedText type="smallBold" style={ui.fieldLabel}>Name</ThemedText>
              <ThemedText>{preview.name}</ThemedText>
            </View>
          ) : null}
          <View style={ui.cardContent}>
            <ThemedText type="smallBold" style={ui.fieldLabel}>Email address</ThemedText>
            <ThemedText>{preview.email}</ThemedText>
          </View>
          <View style={ui.cardContent}>
            <ReaderSectionHeading>Bookshelves</ReaderSectionHeading>
            {preview.bookshelves.map((bookshelf) => (
              <ThemedText key={bookshelf}>{bookshelf}</ThemedText>
            ))}
          </View>
        </ReaderCard>
        <View style={ui.actionRow}>
          <ReaderActionButton label="Edit invitation" variant="outline" onPress={() => setPreview(null)} />
          <ReaderActionButton label="Done with preview" variant="primary" onPress={onBack} />
        </View>
      </ReadersPage>
    );
  }

  return (
    <ReadersPage>
      <ReaderPageHeading title="Invite a Reader" subtitle="Add a name and email, then choose the Bookshelves for this preview." />
      <ReaderNotice>
        Invitations expire after seven days. This preview does not send an email or grant access.
      </ReaderNotice>

      <ReaderCard>
        <View style={ui.fieldGroup}>
          <ThemedText type="smallBold" style={ui.fieldLabel}>Name (optional)</ThemedText>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Reader's name"
            placeholderTextColor={Palette.muted}
            accessibilityLabel="Reader's name, optional"
            accessibilityHint="Enter a name to include in the invitation preview"
            returnKeyType="next"
            style={ui.textInput}
            testID="reader-name"
          />
        </View>

        <View style={ui.fieldGroup}>
          <ThemedText type="smallBold" style={ui.fieldLabel}>Email address</ThemedText>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="name@example.test"
            placeholderTextColor={Palette.muted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email address, required"
            accessibilityHint={emailError ?? 'Enter the Reader’s email address'}
            aria-invalid={!!emailError}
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
        <View style={ui.checkboxList}>
          {bookshelfOptions.map((bookshelf) => {
            const checked = selectedBookshelves.includes(bookshelf.id);
            return (
              <Pressable
                key={bookshelf.id}
                accessibilityRole="checkbox"
                accessibilityLabel={bookshelf.name}
                accessibilityHint="Choose whether this Bookshelf is included in the invitation preview"
                accessibilityState={{ checked }}
                aria-checked={checked}
                onPress={() => toggleBookshelf(bookshelf.id)}
                style={[ui.checkbox, checked && ui.checkboxSelected]}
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

      <ReaderActionButton
        label="Preview invitation"
        variant="primary"
        onPress={showInvitationPreview}
        accessibilityHint="Check the email and Bookshelves, then show a preview without sending anything"
        testID="reader-invitation-preview"
      />
    </ReadersPage>
  );
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
