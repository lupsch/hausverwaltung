-- Feste Texte als Vorlagen: Mieterhöhungsverlangen, NK-Anpassung, Gesellschafter-Anschreiben
ALTER TYPE "TemplateCategory" ADD VALUE IF NOT EXISTS 'MIETERHOEHUNG';
ALTER TYPE "TemplateCategory" ADD VALUE IF NOT EXISTS 'NK_ANPASSUNG';
ALTER TYPE "TemplateCategory" ADD VALUE IF NOT EXISTS 'GESELLSCHAFTER';
