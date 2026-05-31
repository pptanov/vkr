from django.urls import path

from .health import LivenessView, ReadinessView

from .views import (
    RegisterView,
    LoginView,
    LogoutView,
    CookieTokenRefreshView,
    VerifyEmailConfirmView,
    VerifyEmailRequestView,
    VerifyEmailResendPublicView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
    ProfileView,
    ChangePasswordView,
    # Посты
    MyPostListView,
    PostCreateView,
    PostDetailView,
    PostUpdateView,
    PostDeleteView,
    PostCommentListCreateView,
    PostCommentDeleteView,
    PostLikeToggleView,
    PostSaveToggleView,
    # Видео
    MyVideoListView,
    VideoCreateView,
    VideoProcessingStatusView,
    VideoDetailView,
    VideoUpdateView,
    VideoDeleteView,
    VideoCommentListCreateView,
    VideoCommentDeleteView,
    VideoLikeToggleView,
    VideoSaveToggleView,
    # Лента
    MyContentListView,
    PublicFeedView,
    LikedLibraryView,
    SavedLibraryView,
    ProfileImageUploadView,
    PostViewCountView,
    VideoViewCountView,
    ProfileStatsView,
    # Авторы
    AuthorProfileView,
    AuthorContentView,
    AuthorFollowToggleView,
    MyFollowingView,
    SubscriptionsFeedView,
    # Плейлисты
    PlaylistListCreateView,
    PlaylistDetailView,
    PlaylistItemView,
    PlaylistItemReorderView,
)

urlpatterns = [
    # Health checks (probes для оркестрации)
    path('health/', LivenessView.as_view(), name='health-live'),
    path('health/ready/', ReadinessView.as_view(), name='health-ready'),

    # Аутентификация
    path('auth/register/', RegisterView.as_view(), name='register'),
    path('auth/login/', LoginView.as_view(), name='login'),
    path('auth/logout/', LogoutView.as_view(), name='logout'),
    path('auth/token/refresh/', CookieTokenRefreshView.as_view(), name='token_refresh'),
    path('auth/change-password/', ChangePasswordView.as_view(), name='change_password'),
    path('auth/verify-email/request/', VerifyEmailRequestView.as_view(), name='verify_email_request'),
    path('auth/verify-email/resend/', VerifyEmailResendPublicView.as_view(), name='verify_email_resend_public'),
    path('auth/verify-email/confirm/', VerifyEmailConfirmView.as_view(), name='verify_email_confirm'),
    path('auth/password-reset/request/', PasswordResetRequestView.as_view(), name='password_reset_request'),
    path('auth/password-reset/confirm/', PasswordResetConfirmView.as_view(), name='password_reset_confirm'),

    # Профиль
    path('profile/', ProfileView.as_view(), name='profile'),
    path('profile/upload-image/', ProfileImageUploadView.as_view(), name='profile-upload-image'),
    path('profile/stats/', ProfileStatsView.as_view(), name='profile-stats'),

    # Библиотека
    path('library/liked/', LikedLibraryView.as_view(), name='library-liked'),
    path('library/saved/', SavedLibraryView.as_view(), name='library-saved'),

    # Плейлисты
    path('playlists/', PlaylistListCreateView.as_view(), name='playlists'),
    path('playlists/<int:pk>/', PlaylistDetailView.as_view(), name='playlist-detail'),
    path('playlists/<int:pk>/items/', PlaylistItemView.as_view(), name='playlist-items'),
    path('playlists/<int:pk>/items/<int:item_id>/reorder/',
         PlaylistItemReorderView.as_view(), name='playlist-item-reorder'),

    # Посты
    path('posts/', MyPostListView.as_view(), name='my-posts'),
    path('posts/create/', PostCreateView.as_view(), name='post-create'),
    path('posts/<str:pk>/', PostDetailView.as_view(), name='post-detail'),
    path('posts/<str:pk>/update/', PostUpdateView.as_view(), name='post-update'),
    path('posts/<str:pk>/delete/', PostDeleteView.as_view(), name='post-delete'),
    path('posts/<str:pk>/comments/', PostCommentListCreateView.as_view(), name='post-comments'),
    path('posts/<str:pk>/comments/<int:comment_id>/', PostCommentDeleteView.as_view(), name='post-comment-delete'),
    path('posts/<str:pk>/like/', PostLikeToggleView.as_view(), name='post-like'),
    path('posts/<str:pk>/save/', PostSaveToggleView.as_view(), name='post-save'),
    path('posts/<str:pk>/view/', PostViewCountView.as_view(), name='post-view'),

    # Видео
    path('videos/', MyVideoListView.as_view(), name='my-videos'),
    path('videos/create/', VideoCreateView.as_view(), name='video-create'),
    path('videos/<str:pk>/status/', VideoProcessingStatusView.as_view(), name='video-processing-status'),
    path('videos/<str:pk>/', VideoDetailView.as_view(), name='video-detail'),
    path('videos/<str:pk>/update/', VideoUpdateView.as_view(), name='video-update'),
    path('videos/<str:pk>/delete/', VideoDeleteView.as_view(), name='video-delete'),
    path('videos/<str:pk>/comments/', VideoCommentListCreateView.as_view(), name='video-comments'),
    path('videos/<str:pk>/comments/<int:comment_id>/', VideoCommentDeleteView.as_view(), name='video-comment-delete'),
    path('videos/<str:pk>/like/', VideoLikeToggleView.as_view(), name='video-like'),
    path('videos/<str:pk>/save/', VideoSaveToggleView.as_view(), name='video-save'),
    path('videos/<str:pk>/view/', VideoViewCountView.as_view(), name='video-view'),

    # Лента
    path('studio/content/', MyContentListView.as_view(), name='my-content'),
    path('feed/', PublicFeedView.as_view(), name='public-feed'),
    path('feed/subscriptions/', SubscriptionsFeedView.as_view(), name='subscriptions-feed'),
    path('me/following/', MyFollowingView.as_view(), name='my-following'),

    # Авторы (публичные профили)
    path('authors/<int:pk>/', AuthorProfileView.as_view(), name='author-profile'),
    path('authors/<int:pk>/content/', AuthorContentView.as_view(), name='author-content'),
    path('authors/<int:pk>/follow/', AuthorFollowToggleView.as_view(), name='author-follow'),
]
