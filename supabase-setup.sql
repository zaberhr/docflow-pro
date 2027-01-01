update auth.users set email_confirmed_at = now() where email = 'zaberhr@gmail.com';

CREATE OR REPLACE FUNCTION public.is_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND COALESCE(is_approved, false) = true
  );
$$;

ALTER FUNCTION public.is_admin_user() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_admin_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_user() TO authenticated, anon;

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  role TEXT DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  is_approved BOOLEAN DEFAULT false,
  can_edit_pdf BOOLEAN DEFAULT true,
  can_use_converter BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT false;

CREATE TABLE IF NOT EXISTS public.pdf_documents (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  file_url TEXT NOT NULL,
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  message TEXT NOT NULL,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.pdf_documents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.admin_notifications TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_name TEXT;
BEGIN
  v_name := COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1));

  INSERT INTO public.profiles (id, email, full_name, role, is_approved, can_edit_pdf, can_use_converter)
  VALUES (new.id, new.email, v_name, 'user', false, true, true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.admin_notifications (user_id, email, full_name, message)
  VALUES (new.id, new.email, v_name, 'New user registered and awaiting admin approval.');

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles are viewable by authenticated users" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;

CREATE POLICY "Users can view own profile"
ON public.profiles FOR SELECT
USING (auth.uid() = id OR public.is_admin_user());

CREATE POLICY "Admins can update any profile"
ON public.profiles FOR UPDATE
USING (public.is_admin_user());

DROP POLICY IF EXISTS "Authenticated users can view PDFs" ON public.pdf_documents;
CREATE POLICY "Authenticated users can view PDFs"
ON public.pdf_documents FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Only Admins can upload PDFs" ON public.pdf_documents;
CREATE POLICY "Only Admins can upload PDFs"
ON public.pdf_documents FOR INSERT WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Only Admins can delete PDFs" ON public.pdf_documents;
CREATE POLICY "Only Admins can delete PDFs"
ON public.pdf_documents FOR DELETE USING (public.is_admin_user());

DROP POLICY IF EXISTS "Admins can view notifications" ON public.admin_notifications;
CREATE POLICY "Admins can view notifications"
ON public.admin_notifications FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "Admins can update notifications" ON public.admin_notifications;
CREATE POLICY "Admins can update notifications"
ON public.admin_notifications FOR UPDATE USING (public.is_admin_user());

INSERT INTO storage.buckets (id, name, public) VALUES ('pdfs', 'pdfs', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Anyone can view PDF files" ON storage.objects;
CREATE POLICY "Anyone can view PDF files" ON storage.objects
FOR SELECT USING (bucket_id = 'pdfs');

DROP POLICY IF EXISTS "Only Admins can upload PDF files" ON storage.objects;
CREATE POLICY "Only Admins can upload PDF files" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'pdfs' AND public.is_admin_user());

DROP POLICY IF EXISTS "Only Admins can update PDF files" ON storage.objects;
CREATE POLICY "Only Admins can update PDF files" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'pdfs' AND public.is_admin_user());

DROP POLICY IF EXISTS "Only Admins can delete PDF files" ON storage.objects;
CREATE POLICY "Only Admins can delete PDF files" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'pdfs' AND public.is_admin_user());
