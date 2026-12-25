"use client";

import { FormEvent, SetStateAction, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { addRecipeToCollection, createRecipeCollection, getRecipeCollections } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RecipeCollection } from "@/lib/types";
import { useTranslation } from "@/lib/useTranslation";
import { Dropdown } from "./Dropdown";
import styles from "./CollectionPicker.module.scss";

type Props = {
  recipeId: string;
  collections: RecipeCollection[];
  onCollectionChange: (collection: RecipeCollection) => void;
  onAdded?: () => void;
  onBusyChange?: (busy: boolean) => void;
  onOpen?: () => void;
  loading?: boolean;
  disabled?: boolean;
};

const CREATE = "__create_collection__";

export function usePickerCollections(token: string | null, isLoggedIn: boolean, scope?: string) {
  const { showApiError } = useAuth();
  const { t } = useTranslation();
  const [state, setState] = useState<{ token: string | null; items: RecipeCollection[] }>({ token: null, items: [] });
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const mounted = useRef(false);
  const activeToken = isLoggedIn ? token : null;
  const tokenRef = useRef(activeToken);
  const session = useRef(0);
  useLayoutEffect(() => {
    tokenRef.current = activeToken;
    session.current++;
  }, [activeToken, scope]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current++; };
  }, []);
  useEffect(() => {
    request.current++;
    setState({ token: activeToken, items: [] });
    setLoading(false);
  }, [activeToken, scope]);

  const setCollections = useCallback((update: SetStateAction<RecipeCollection[]>) => {
    request.current++;
    setLoading(false);
    setState((previous) => {
      const items = previous.token === tokenRef.current ? previous.items : [];
      return { token: tokenRef.current, items: typeof update === "function" ? update(items) : update };
    });
  }, []);

  const loadCollections = useCallback(async () => {
    if (!activeToken) return;
    const id = ++request.current;
    const generation = session.current;
    const valid = () => mounted.current && tokenRef.current === activeToken && session.current === generation && id === request.current;
    setLoading(true);
    try {
      const items = await getRecipeCollections(activeToken);
      if (valid()) {
        setState({ token: activeToken, items });
      }
    } catch (error) {
      if (valid()) {
        showApiError(error, t("collectionAddRecipeFailed"));
      }
    } finally {
      if (valid()) setLoading(false);
    }
  }, [activeToken, showApiError, t]);

  function currentSession() {
    const generation = session.current;
    return () => mounted.current && session.current === generation;
  }

  return { collections: state.token === activeToken ? state.items : [], setCollections, loadCollections, collectionsLoading: loading, currentSession };
}

export function CollectionPicker({ recipeId, collections, onCollectionChange, onAdded, onBusyChange, onOpen, loading, disabled }: Props) {
  const { token, showApiError, showSuccess } = useAuth();
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastAddedId, setLastAddedId] = useState("");
  const identity = useRef({ token, recipeId, generation: 0 });
  const mounted = useRef(false);
  const busyRef = useRef(false);
  const busyCallback = useRef(onBusyChange);
  useLayoutEffect(() => { busyCallback.current = onBusyChange; }, [onBusyChange]);
  useLayoutEffect(() => {
    if (identity.current.token !== token || identity.current.recipeId !== recipeId) {
      identity.current = { token, recipeId, generation: identity.current.generation + 1 };
    }
  }, [token, recipeId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (busyRef.current) busyCallback.current?.(false);
    };
  }, []);
  useEffect(() => {
    if (busyRef.current) {
      busyRef.current = false;
      busyCallback.current?.(false);
      setBusy(false);
    }
    setCreating(false);
    setName("");
    setLastAddedId("");
  }, [token, recipeId]);
  const current = collections.find((collection) => collection.id === lastAddedId && collection.recipeIds.includes(recipeId))
    ?? collections.find((collection) => collection.recipeIds.includes(recipeId));

  function setPending(value: boolean) {
    busyRef.current = value;
    setBusy(value);
    onBusyChange?.(value);
  }

  async function add(collectionId: string, operationToken: string, generation: number) {
    const valid = () => mounted.current && identity.current.token === operationToken && identity.current.generation === generation;
    try {
      const updated = await addRecipeToCollection(collectionId, recipeId, operationToken);
      if (!valid()) return;
      onCollectionChange(updated);
      setLastAddedId(updated.id);
      onAdded?.();
      showSuccess(t("recipeAddedToNamedCollection", { name: updated.name }));
    } catch (error) {
      if (valid()) showApiError(error, t("collectionAddRecipeFailed"));
    } finally {
      if (valid()) setPending(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !name.trim() || busyRef.current || loading || disabled) return;
    const generation = identity.current.generation;
    const valid = () => mounted.current && identity.current.token === token && identity.current.generation === generation;
    setPending(true);
    let created: RecipeCollection;
    try {
      created = await createRecipeCollection(name.trim(), token);
      if (!valid()) return;
      onCollectionChange(created);
      setCreating(false);
      setName("");
    } catch (error) {
      if (!valid()) return;
      showApiError(error, t("collectionCreateFailed"));
      setPending(false);
      return;
    }
    await add(created.id, token, generation);
  }

  return (
    <div className={styles.picker}>
      <Dropdown
        label={t("chooseCollection")}
        placeholder={t("chooseCollection")}
        value={current?.id ?? ""}
        disabled={disabled || busy}
        onOpen={onOpen}
        options={[
          ...(loading ? [{ value: "__loading_collections__", label: t("loading"), disabled: true }] : []),
          ...collections.map((collection) => ({ value: collection.id, label: collection.name, disabled: loading })),
          { value: CREATE, label: t("createCollectionButton"), action: true },
        ]}
        onChange={(value) => {
          if (value === CREATE) {
            setCreating(true);
          } else if (value && token && !busyRef.current && !loading) {
            setCreating(false);
            setPending(true);
            void add(value, token, identity.current.generation);
          }
        }}
      />
      {creating ? (
        <form className={styles.create} onSubmit={(event) => void create(event)}>
          <label>
            <span>{t("newCollectionName")}</span>
            <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder={t("collectionNamePlaceholder")} disabled={busy || disabled} />
          </label>
          <div className={styles.actions}>
            <button type="submit" disabled={busy || loading || disabled || !name.trim()}>{busy ? t("saving") : t("createCollectionButton")}</button>
            <button type="button" disabled={busy || disabled} onClick={() => { setCreating(false); setName(""); }}>{t("cancel")}</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
