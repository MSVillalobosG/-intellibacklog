
-- ============================================================
-- INTELLIBACKLOG - CREACIÓN DEL PRIMER ADMINISTRADOR
-- Ejecutar UNA SOLA VEZ por proyecto.
--
-- REQUISITO PREVIO:
-- Crear el usuario en Supabase > Authentication > Users.
-- Utilizar el mismo correo que aparece en la sección DATOS.
-- Activar Auto Confirm User.
--
-- Los demás usuarios se crean desde Gestión de usuarios
-- dentro de Intellibacklog.
-- ============================================================

DO $$
DECLARE
    -- ========================================================
    -- DATOS DEL PRIMER ADMINISTRADOR
    -- Si utilizas otro correo, debe coincidir con Authentication.
    -- ========================================================
    v_email     TEXT := 'miltonvillalobos31@gmail.com';
    v_username  TEXT := 'admin.intellibacklog';
    v_full_name TEXT := 'Milton Villalobos';

    v_id       UUID;
    v_role_id  UUID;

BEGIN

    -- --------------------------------------------------------
    -- 1. Normalizar los datos
    -- --------------------------------------------------------
    v_email     := LOWER(TRIM(v_email));
    v_username  := LOWER(TRIM(v_username));
    v_full_name := TRIM(v_full_name);

    -- --------------------------------------------------------
    -- 2. Validar que los datos estén completos
    -- --------------------------------------------------------
    IF v_email IS NULL OR v_email = ''
       OR v_username IS NULL OR v_username = ''
       OR v_full_name IS NULL OR v_full_name = '' THEN

        RAISE EXCEPTION
            'Debes completar el correo, usuario y nombre completo.';
    END IF;

    -- --------------------------------------------------------
    -- 3. Validar formato del nombre de usuario
    -- Permitidos: minúsculas, números, punto, guion y guion bajo.
    -- Longitud: entre 3 y 40 caracteres.
    -- --------------------------------------------------------
    IF v_username !~ '^[a-z0-9._-]{3,40}$' THEN

        RAISE EXCEPTION
            'El usuario debe tener entre 3 y 40 caracteres. Solo se permiten minúsculas, números, punto, guion y guion bajo.';
    END IF;

    -- --------------------------------------------------------
    -- 4. Verificar que no exista ya un administrador
    -- --------------------------------------------------------
    IF EXISTS (
        SELECT 1
        FROM public.user_roles ur
        INNER JOIN public.roles r
            ON r.id = ur.role_id
        WHERE r.code = 'ADMIN'
    ) THEN

        RAISE EXCEPTION
            'Ya existe un administrador. Los demás usuarios deben crearse desde Gestión de usuarios.';
    END IF;

    -- --------------------------------------------------------
    -- 5. Buscar la cuenta previamente creada en Auth
    -- --------------------------------------------------------
    SELECT id
    INTO v_id
    FROM auth.users
    WHERE LOWER(email) = v_email;

    IF v_id IS NULL THEN

        RAISE EXCEPTION
            'No existe el correo % en Authentication > Users. Debes crear primero la cuenta y activar Auto Confirm User.',
            v_email;
    END IF;

    -- --------------------------------------------------------
    -- 6. Verificar que el rol ADMIN exista
    -- --------------------------------------------------------
    SELECT id
    INTO v_role_id
    FROM public.roles
    WHERE code = 'ADMIN';

    IF v_role_id IS NULL THEN

        RAISE EXCEPTION
            'No se encontró el rol ADMIN en la tabla public.roles.';
    END IF;

    -- --------------------------------------------------------
    -- 7. Evitar perfiles o nombres duplicados
    -- --------------------------------------------------------
    IF EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_id
           OR LOWER(username) = v_username
           OR LOWER(email) = v_email
    ) THEN

        RAISE EXCEPTION
            'La cuenta o el nombre de usuario ya tienen un perfil registrado.';
    END IF;

    -- --------------------------------------------------------
    -- 8. Crear el perfil del administrador
    -- --------------------------------------------------------
    INSERT INTO public.profiles (
        id,
        username,
        full_name,
        email
    )
    VALUES (
        v_id,
        v_username,
        v_full_name,
        v_email
    );

    -- --------------------------------------------------------
    -- 9. Asignar el rol ADMIN
    -- --------------------------------------------------------
    INSERT INTO public.user_roles (
        user_id,
        role_id
    )
    VALUES (
        v_id,
        v_role_id
    );

    RAISE NOTICE
        'Administrador creado correctamente: %',
        v_email;

END $$;


-- ============================================================
-- 10. VERIFICACIÓN DEL PRIMER ADMINISTRADOR
-- Debe aparecer una fila con el rol ADMIN y estado activo.
-- ============================================================

SELECT
    p.username,
    p.full_name,
    p.email,
    p.is_active,
    r.code AS rol,
    a.name AS area

FROM public.profiles p

INNER JOIN public.user_roles ur
    ON ur.user_id = p.id

INNER JOIN public.roles r
    ON r.id = ur.role_id

LEFT JOIN public.areas a
    ON a.id = p.area_id

WHERE r.code = 'ADMIN';
