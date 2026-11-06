import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  interactive?: boolean;
};

export function Card({ interactive = false, className, ...rest }: CardProps) {
  return (
    <div
      className={cx(styles.card, interactive && styles.cardInteractive, className)}
      {...rest}
    />
  );
}

export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(styles.cardHeader, className)} {...rest} />;
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(styles.cardBody, className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(styles.cardFooter, className)} {...rest} />;
}

export type CardSectionProps = {
  title?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
};

export function CardSection({ title, action, children, className }: CardSectionProps) {
  return (
    <Card className={className}>
      {(title || action) && (
        <CardHeader>
          <div>{title}</div>
          {action}
        </CardHeader>
      )}
      <CardBody>{children}</CardBody>
    </Card>
  );
}
