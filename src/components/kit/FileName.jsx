import { Fragment } from 'react';

/** A file name that breaks after _ or - and before its ending where it can. Its parent still needs wrap-anywhere for names without any. */
export function FileName({ children: name }) {
  return name.split(/(?<=[_-])|(?=\.\w+$)/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
