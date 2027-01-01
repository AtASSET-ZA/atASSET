import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import DropdownOverlay from '../../components/DropdownOverlay';
import styles from './page.module.css';

type SelectOption<T extends string> = { value: T; label: string };

export default function CustomSelect<T extends string>({
  name,
  value,
  options,
  onChange,
  placeholder = "Select an option",
  ariaLabel,
  invalid,
}: {
  name: string;
  value: T | "";
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  placeholder?: string;
  ariaLabel?: string;
  invalid?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedOption = options.find((option) => option.value === value);
  const selectedIndex = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );
  const buttonId = `${name}-dropdown-button`;
  const listboxId = `${name}-dropdown-listbox`;

  const focusOption = (index: number) => {
    if (!options.length) {
      return;
    }

    const nextIndex = (index + options.length) % options.length;
    optionRefs.current[nextIndex]?.focus();
  };

  const openMenu = (focusIndex = selectedIndex) => {
    setIsOpen(true);
    window.requestAnimationFrame(() => focusOption(focusIndex));
  };

  const closeMenu = (restoreButtonFocus = false) => {
    setIsOpen(false);

    if (restoreButtonFocus) {
      buttonRef.current?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        rootRef.current &&
        !rootRef.current.contains(target) &&
        !document.getElementById(listboxId)?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu(true);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleDocumentKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [isOpen, listboxId]);

  const commitChange = (nextValue: T) => {
    onChange(nextValue);
    closeMenu(true);
  };

  const handleButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu(selectedIndex);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(selectedOption ? selectedIndex : options.length - 1);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();

      if (isOpen) {
        closeMenu();
      } else {
        openMenu(selectedIndex);
      }
    }
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    nextValue: T,
    optionIndex: number,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      commitChange(nextValue);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(optionIndex + 1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(optionIndex - 1);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      focusOption(options.length - 1);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    }

    if (event.key === "Tab") {
      closeMenu(true);
    }
  };

  return (
    <div
      ref={rootRef}
      className={`${styles.customSelect} ${isOpen ? styles.customSelectOpen : ""}`}
    >
      <input type="hidden" name={name} value={value} />
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        className={`${styles.customSelectButton} ${!selectedOption ? styles.customSelectPlaceholder : ""}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'signup-error-' + name : undefined}
        aria-controls={listboxId}
        aria-label={
          ariaLabel
            ? `${ariaLabel}: ${selectedOption?.label ?? placeholder}`
            : undefined
        }
        onClick={() => {
          if (isOpen) {
            closeMenu();
          } else {
            openMenu(selectedIndex);
          }
        }}
        onKeyDown={handleButtonKeyDown}
      >
        <span className={styles.customSelectButtonCopy}>
          {selectedOption?.label ?? placeholder}
        </span>
        <span className={styles.customSelectChevron} aria-hidden="true" />
      </button>

      {isOpen ? (
        <DropdownOverlay
          id={listboxId}
          anchorRef={buttonRef}
          gap={6}
          className={styles.customSelectMenu}
          role="listbox"
          aria-labelledby={buttonId}
        >
          {options.map((option, optionIndex) => {
            const isSelected = option.value === value;

            return (
              <button
                key={option.value}
                ref={(element) => {
                  optionRefs.current[optionIndex] = element;
                }}
                type="button"
                role="option"
                tabIndex={
                  isSelected || (!selectedOption && optionIndex === 0) ? 0 : -1
                }
                aria-selected={isSelected}
                className={`${styles.customSelectOption} ${
                  isSelected ? styles.customSelectOptionSelected : ""
                }`}
                onClick={() => commitChange(option.value)}
                onKeyDown={(event) =>
                  handleOptionKeyDown(event, option.value, optionIndex)
                }
              >
                <span>{option.label}</span>
                {isSelected ? (
                  <span className={styles.customSelectCheck} aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </DropdownOverlay>
      ) : null}
    </div>
  );
}
