import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { SidebarContextProvider, useSidebar } from "./context";
import { useAutoFocus } from "./ui/auto-focus";
import { TYPE, radius } from "./ui/tokens";

/** A one-line name prompt, drawn with the host's modal so it follows the Paseo theme. */
interface NameRequest {
  title: string;
  initial?: string;
  /** The confirm button, such as "Create". */
  action: string;
  /** Field label and placeholder; "Name" by default. */
  placeholder?: string;
  /** Cleans the text; undefined means it is not acceptable yet and the button stays off. */
  validate?(text: string): string | undefined;
  /** Existing names offered under the field; picking one fills it in. */
  suggestions?: readonly string[];
  /** Drawn beside the field from the cleaned value as it is typed, such as a colour swatch. */
  preview?(value: string | undefined): ReactNode;
  onSubmit(name: string): void;
}

const AskContext = createContext<((request: NameRequest) => void) | null>(null);

/** Opens the name prompt: `const ask = useAskName(); ask({ title, action, onSubmit })`. */
export function useAskName(): (request: NameRequest) => void {
  const ask = useContext(AskContext);
  if (!ask) throw new Error("DialogProvider is missing");
  return ask;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<NameRequest | null>(null);
  const ask = useCallback((next: NameRequest) => setRequest(next), []);
  const close = useCallback(() => setRequest(null), []);
  const value = useMemo(() => ask, [ask]);
  return (
    <AskContext.Provider value={value}>
      {children}
      {request ? <NameDialog key={request.title} request={request} close={close} /> : null}
    </AskContext.Provider>
  );
}

function NameDialog({ request, close }: { request: NameRequest; close: () => void }) {
  const sidebar = useSidebar();
  const { theme, touch } = sidebar;
  const focus = useAutoFocus();
  const [draft, setDraft] = useState(request.initial ?? "");
  const typed = draft.trim();
  const name = request.validate ? request.validate(typed) : typed;
  const needle = typed.toLowerCase();
  const shown = (request.suggestions ?? [])
    .filter((item) => item.toLowerCase() !== needle && item.toLowerCase().includes(needle))
    .slice(0, 8);
  const submit = () => {
    if (!name) return;
    close();
    request.onSubmit(name);
  };
  return (
    <Modal title={request.title} open onOpenChange={(open) => (open ? undefined : close())}>
      <Modal.Content>
        {/* On phones the host draws the modal as a sheet in its own tree at the app root, outside
            the sidebar's provider; hand the context back in so the content can read it. */}
        <SidebarContextProvider value={sidebar}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {request.preview ? request.preview(name) : null}
            <View style={{ flex: 1 }}>
              <TextInput
                accessibilityLabel={request.placeholder ?? "Name"}
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={submit}
                {...focus}
                selectTextOnFocus
                placeholder={request.placeholder ?? "Name"}
                placeholderTextColor={theme.colors.foregroundMuted}
                style={{
                  height: touch ? 44 : 36,
                  paddingHorizontal: 10,
                  borderRadius: radius.r2,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  color: theme.colors.foreground,
                  fontSize: TYPE.row.size,
                }}
              />
            </View>
          </View>
          {shown.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {shown.map((suggestion) => (
                <Pressable
                  key={suggestion}
                  accessibilityRole="button"
                  accessibilityLabel={suggestion}
                  onPress={() => setDraft(suggestion)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text style={{ color: theme.colors.foreground, fontSize: TYPE.body.size }}>{suggestion}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <DialogButton label="Cancel" onPress={close} />
            <DialogButton label={request.action} onPress={submit} primary disabled={!name} />
          </View>
        </SidebarContextProvider>
      </Modal.Content>
    </Modal>
  );
}

function DialogButton({
  label,
  onPress,
  primary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const { theme, touch } = useSidebar();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: touch ? 44 : 32,
        paddingHorizontal: 14,
        borderRadius: radius.r2,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        backgroundColor: primary ? theme.colors.accent : theme.colors.surface2,
      })}
    >
      <Text
        style={{
          color: primary ? theme.colors.accentForeground : theme.colors.foreground,
          fontSize: TYPE.row.size,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
