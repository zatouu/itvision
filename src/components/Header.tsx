'use client'

import { useState, useRef, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Menu, X, Phone, Mail, ChevronDown, Home as HomeIcon, Boxes, CircuitBoard, Images, Info, MessageSquare, Camera, Lock, Home as House, Flame, Cable, Wrench, Shield, ArrowRight, FileCheck, UserPlus, Package, BedDouble } from 'lucide-react'
import { cn } from '@/lib/utils'
import UnifiedLoginButton from './UnifiedLoginButton'
import ThemeToggle from './ThemeToggle'

const Header = () => {
  const pathname = usePathname()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isServicesOpen, setIsServicesOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const headerRef = useRef<HTMLElement>(null)

  // Fermeture du menu au clic extérieur
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        isMenuOpen &&
        menuRef.current &&
        !menuRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsMenuOpen(false)
      }
    }

    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isMenuOpen])

  useEffect(() => {
    const header = headerRef.current
    if (!header) return

    const updateHeaderHeight = () => {
      const height = Math.ceil(header.getBoundingClientRect().height)
      document.documentElement.style.setProperty('--header-height', `${height}px`)
    }

    updateHeaderHeight()

    const observer = new ResizeObserver(updateHeaderHeight)
    observer.observe(header)
    window.addEventListener('resize', updateHeaderHeight)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateHeaderHeight)
    }
  }, [])

  const navigation = [
    { name: 'Accueil', href: '/', icon: HomeIcon },
    { name: 'Services', href: '/services', icon: Boxes },
    { name: 'Équipements', href: '/produits', icon: Package },
    { name: 'Digitalisation', href: '/digitalisation', icon: CircuitBoard },
    { name: 'Life+', href: '/lifeplus', icon: BedDouble },
    { name: 'Réalisations', href: '/realisations', icon: Images },
    { name: 'À propos', href: '/about', icon: Info },
    { name: 'Contact', href: '/contact', icon: MessageSquare },
  ] as const

  const servicesMenu = [
    { 
      name: 'Vidéosurveillance', 
      href: '/services/videosurveillance', 
      icon: Camera,
      description: 'Caméras HD/4K, analyses intelligentes et supervision temps réel'
    },
    { 
      name: "Contrôle d'accès", 
      href: '/services/controle-acces', 
      icon: Lock,
      description: 'Badges RFID, biométrie et gestion centralisée des autorisations'
    },
    { 
      name: 'Domotique', 
      href: '/domotique', 
      icon: House,
      description: 'Protocoles mesh avancés et solutions sur-mesure connectées'
    },
    { 
      name: 'Sécurité incendie', 
      href: '/services/securite-incendie', 
      icon: Flame,
      description: 'Détection précoce et extinction automatique conformes aux normes'
    },
    { 
      name: 'Câblage Réseau & TV', 
      href: '/services/network-cabling', 
      icon: Cable,
      description: 'Infrastructure Cat6A/Cat7 et prises TV/satellite professionnelles'
    },
    { 
      name: 'Fibre Optique FTTH', 
      href: '/services/fiber-optic', 
      icon: Shield,
      description: 'Installation BPI, PBO et PTO avec dossier technique opérateur'
    },
    { 
      name: 'Maintenance & Support', 
      href: '/services/maintenance', 
      icon: Wrench,
      description: 'Support 24h/7j et maintenance préventive de tous équipements'
    },
    { 
      name: 'Digitalisation PME', 
      href: '/digitalisation', 
      icon: CircuitBoard,
      description: 'Transformation digitale et automatisation des processus pour PME'
    },
    { 
      name: 'QHSE', 
      href: '/services/qhse', 
      icon: FileCheck,
      description: 'Qualité, Hygiène, Sécurité, Environnement - Personnel certifié'
    },
  ] as const

  // Supprimé - remplacé par UnifiedLoginButton

  return (
    <header ref={headerRef} className="bg-white/98 dark:bg-slate-950/95 backdrop-blur-md shadow-lg fixed w-full top-0 z-50 border-b border-emerald-100 dark:border-slate-800">
      {/* Barre de contact - réduite */}
      <div className="bg-gradient-to-r from-emerald-600 to-slate-600 text-white py-1.5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center text-sm">
            <div className="flex items-center space-x-6">
              <div className="flex items-center space-x-2">
                <Phone className="h-4 w-4" />
                <span className="font-medium">+221 77 7438220</span>
              </div>
              <div className="flex items-center space-x-2">
                <Mail className="h-4 w-4" />
                <span className="font-medium">contact@itvisionplus.sn</span>
              </div>
            </div>
            <div className="hidden md:block">
              <span className="font-medium">Intervention 24h/7j - Devis gratuit</span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation principale - optimisée */}
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center py-0">
          <div className="flex items-center shrink-0">
            <Link href="/" className="flex items-center gap-3 shrink-0">
              {/* Texte bleu nuit sur header clair / blanc sur header sombre — largeur fixe pour ne jamais empiéter sur le menu */}
              <Image
                src="/logo-header-dark-text.png"
                alt="IT Vision"
                width={554}
                height={100}
                className="w-[150px] sm:w-[175px] lg:w-[200px] h-auto object-contain dark:hidden"
                priority
              />
              <Image
                src="/Complet transparent vert.png"
                alt="IT Vision"
                width={554}
                height={100}
                className="hidden dark:block w-[150px] sm:w-[175px] lg:w-[200px] h-auto object-contain"
                priority
              />
            </Link>
          </div>

          {/* Menu desktop - spacieux et moderne */}
          <div className="hidden lg:flex items-center flex-1 justify-between ml-6 xl:ml-14">
            <div className="flex items-center space-x-1 flex-1">
              {/* Liens principaux — texte seul : le conteneur 1280px ne peut pas accueillir les icônes */}
              {navigation.map((item) => {
                const isServices = item.name === 'Services'
                if (isServices) {
                  return (
                    <div className="relative group flex-1" key={item.name}>
                      <Link
                        href={item.href}
                        className="flex items-center gap-1 text-stone-700 dark:text-stone-200 hover:text-emerald-600 px-3 py-1 text-sm font-medium transition-all duration-300 hover:bg-emerald-50/50 dark:hover:bg-emerald-900/20 rounded-xl w-full justify-start group"
                      >
                        <span className="whitespace-nowrap">{item.name}</span>
                        <ChevronDown className="ml-auto h-4 w-4 text-stone-400 dark:text-stone-500 group-hover:text-emerald-500 transition-colors" />
                      </Link>
                      <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-300 absolute left-0 mt-2 w-[900px] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-stone-100 dark:border-slate-800 z-50 overflow-hidden">
                        <div className="p-8">
                          {/* Header du menu */}
                          <div className="mb-8">
                            <h3 className="text-xl font-bold text-stone-900 dark:text-white mb-2">Nos Services</h3>
                            <p className="text-sm text-stone-600 dark:text-stone-400">Solutions complètes de sécurité électronique</p>
                          </div>
                          
                          {/* Grid 3 colonnes */}
                          <div className="grid grid-cols-3 gap-8">
                            {/* Colonne SÉCURITÉ */}
                            <div>
                              <h4 className="text-xs font-bold text-emerald-600 uppercase tracking-wider mb-5 flex items-center gap-2">
                                <Shield className="h-4 w-4" />
                                SÉCURITÉ
                              </h4>
                              <div className="space-y-2">
                                {servicesMenu.slice(0, 3).map((s) => {
                                  const SIcon = s.icon
                                  return (
                                    <Link
                                      key={s.name}
                                      href={s.href}
                                      className="block p-4 rounded-xl hover:bg-gradient-to-r hover:from-emerald-50 hover:to-slate-50 dark:hover:from-emerald-900/30 dark:hover:to-slate-900/20 transition-all duration-200 group/item border border-transparent hover:border-emerald-100 dark:hover:border-emerald-800"
                                    >
                                      <div className="flex items-start gap-4">
                                        <div className="flex-shrink-0 w-10 h-10 bg-gradient-to-br from-emerald-100 to-slate-100 dark:from-emerald-900/40 dark:to-slate-900/40 rounded-xl flex items-center justify-center group-hover/item:from-emerald-500 group-hover/item:to-slate-500 transition-all duration-300 shadow-sm">
                                          <SIcon className="h-5 w-5 text-emerald-600 group-hover/item:text-white transition-colors" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <h5 className="font-semibold text-stone-900 dark:text-white text-sm mb-1 group-hover/item:text-emerald-600 transition-colors">{s.name}</h5>
                                          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-2">{s.description}</p>
                                        </div>
                                      </div>
                                    </Link>
                                  )
                                })}
                              </div>
                            </div>

                            {/* Colonne INFRASTRUCTURE */}
                            <div>
                              <h4 className="text-xs font-bold text-emerald-600 uppercase tracking-wider mb-5 flex items-center gap-2">
                                <Cable className="h-4 w-4" />
                                INFRASTRUCTURE
                              </h4>
                              <div className="space-y-2">
                                {servicesMenu.slice(3, 6).map((s) => {
                                  const SIcon = s.icon
                                  return (
                                    <Link
                                      key={s.name}
                                      href={s.href}
                                      className="block p-4 rounded-xl hover:bg-gradient-to-r hover:from-emerald-50 hover:to-slate-50 dark:hover:from-emerald-900/30 dark:hover:to-slate-900/20 transition-all duration-200 group/item border border-transparent hover:border-slate-100 dark:hover:border-slate-800"
                                    >
                                      <div className="flex items-start gap-4">
                                        <div className="flex-shrink-0 w-10 h-10 bg-gradient-to-br from-emerald-100 to-slate-100 dark:from-emerald-900/40 dark:to-slate-900/40 rounded-xl flex items-center justify-center group-hover/item:from-emerald-500 group-hover/item:to-slate-500 transition-all duration-300 shadow-sm">
                                          <SIcon className="h-5 w-5 text-emerald-600 group-hover/item:text-white transition-colors" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <h5 className="font-semibold text-stone-900 dark:text-white text-sm mb-1 group-hover/item:text-emerald-600 transition-colors">{s.name}</h5>
                                          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-2">{s.description}</p>
                                        </div>
                                      </div>
                                    </Link>
                                  )
                                })}
                              </div>
                            </div>

                            {/* Colonne SUPPORT */}
                            <div>
                              <h4 className="text-xs font-bold text-emerald-600 uppercase tracking-wider mb-5 flex items-center gap-2">
                                <Wrench className="h-4 w-4" />
                                SUPPORT
                              </h4>
                              <div className="space-y-2">
                                {servicesMenu.slice(6).map((s) => {
                                  const SIcon = s.icon
                                  return (
                                    <Link
                                      key={s.name}
                                      href={s.href}
                                      className="block p-4 rounded-xl hover:bg-gradient-to-r hover:from-emerald-50 hover:to-slate-50 dark:hover:from-emerald-900/30 dark:hover:to-slate-900/20 transition-all duration-200 group/item border border-transparent hover:border-emerald-100 dark:hover:border-emerald-800"
                                    >
                                      <div className="flex items-start gap-4">
                                        <div className="flex-shrink-0 w-10 h-10 bg-gradient-to-br from-emerald-100 to-slate-100 dark:from-emerald-900/40 dark:to-slate-900/40 rounded-xl flex items-center justify-center group-hover/item:from-emerald-500 group-hover/item:to-slate-500 transition-all duration-300 shadow-sm">
                                          <SIcon className="h-5 w-5 text-emerald-600 group-hover/item:text-white transition-colors" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <h5 className="font-semibold text-stone-900 dark:text-white text-sm mb-1 group-hover/item:text-emerald-600 transition-colors">{s.name}</h5>
                                          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-2">{s.description}</p>
                                        </div>
                                      </div>
                                    </Link>
                                  )
                                })}
                              </div>
                            </div>
                          </div>
                          
                          {/* Footer du menu */}
                          <div className="border-t border-stone-100 dark:border-slate-800 mt-8 pt-6 flex justify-between items-center">
                            <div className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-2">
                              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
                              Expertise IT Vision depuis 2019
                            </div>
                            <Link
                              href="/services"
                              className="flex items-center gap-2 text-sm font-semibold text-white bg-gradient-to-r from-emerald-500 to-slate-600 px-6 py-2.5 rounded-xl hover:from-emerald-600 hover:to-slate-700 transition-all duration-200 shadow-lg hover:shadow-xl"
                            >
                              Voir tous nos services
                              <ArrowRight className="h-4 w-4" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                }
                if (item.name === 'Life+') {
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      className="relative flex items-center gap-1 px-2 py-1 text-sm font-bold rounded-xl flex-1 justify-start group transition-all duration-300 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md hover:shadow-lg hover:from-emerald-500 hover:to-teal-500"
                    >
                      <span className="whitespace-nowrap">{item.name}</span>
                      <span className="hidden 2xl:inline-block bg-white/25 backdrop-blur-sm px-1 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide">
                        Nouveau
                      </span>
                    </Link>
                  )
                }
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className="flex items-center gap-3 text-stone-700 dark:text-stone-200 hover:text-emerald-600 px-3 py-1 text-sm font-medium transition-all duration-300 hover:bg-emerald-50/50 dark:hover:bg-emerald-900/20 rounded-xl flex-1 justify-start group"
                  >
                    <span className="whitespace-nowrap">{item.name}</span>
                  </Link>
                )
              })}
            </div>

            {/* Séparateur */}
            <div className="h-8 w-px bg-stone-200 dark:bg-slate-700 mx-2 xl:mx-4"></div>
            
            {/* Actions */}
            <div className="flex items-center gap-2 xl:gap-3">
              <ThemeToggle />
              <Link
                href="/portail-entreprise"
                className="hidden sm:inline-flex items-center gap-2 px-2 xl:px-4 py-2 text-sm font-semibold text-stone-700 dark:text-stone-200 hover:text-emerald-600 hover:bg-stone-50 dark:hover:bg-slate-900 rounded-lg transition-all duration-300"
              >
                <UserPlus className="h-4 w-4" />
                <span className="hidden xl:inline">Espace client</span>
                <span className="sr-only xl:hidden">Espace client</span>
              </Link>
              {/* Bouton "Connexion" (Admin / Général) */}
              <UnifiedLoginButton variant="header" />
            </div>
          </div>

          {/* Supprimer le CTA devis redondant pour aérer la barre */}

          {/* Menu mobile — visible jusqu'à lg (le menu desktop n'apparaît qu'en lg) */}
          <div className="lg:hidden">
            <button
              ref={buttonRef}
              aria-label={isMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={isMenuOpen}
              aria-controls="mobile-menu"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="text-stone-700 dark:text-stone-200 hover:text-emerald-600 transition-colors duration-300 p-2"
            >
              {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>

          {/* Menu mobile dropdown - amélioré */}
        {isMenuOpen && (
          <div ref={menuRef} className="lg:hidden">
            <div className="px-2 pt-2 pb-4 space-y-2 bg-white dark:bg-slate-950 border-t border-stone-100 dark:border-slate-800 shadow-lg">
              {/* Accueil */}
              <Link
                href="/"
                className="flex items-center gap-2 text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-slate-900 block px-4 py-3 text-base font-semibold transition-all duration-300 rounded-lg"
                onClick={() => setIsMenuOpen(false)}
              >
                <HomeIcon className="h-5 w-5 text-stone-500 dark:text-stone-400" />
                Accueil
              </Link>

              {/* Services - accordéon */}
              <button
                onClick={() => setIsServicesOpen(!isServicesOpen)}
                className="w-full flex items-center justify-between px-4 py-3 text-base font-semibold text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-slate-900 rounded-lg transition-all"
                aria-expanded={isServicesOpen}
              >
                <span className="flex items-center gap-2">
                  <Boxes className="h-5 w-5 text-stone-500 dark:text-stone-400" />
                  Services
                </span>
                <ChevronDown className={`h-5 w-5 transition-transform ${isServicesOpen ? 'rotate-180' : ''}`} />
              </button>
              {isServicesOpen && (
                <div className="pl-4 space-y-1">
                  {servicesMenu.map((s) => {
                    const SIcon = s.icon
                    return (
                      <Link
                        key={s.name}
                        href={s.href}
                        className="flex items-center gap-2 px-4 py-2 text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-slate-900 rounded-lg text-sm"
                        onClick={() => setIsMenuOpen(false)}
                      >
                        <SIcon className="h-4 w-4 text-stone-500 dark:text-stone-400" />
                        {s.name}
                      </Link>
                    )
                  })}
                </div>
              )}

              {/* Autres liens */}
              {navigation.filter((n) => n.name !== 'Accueil' && n.name !== 'Services').map((item) => {
                const Icon = item.icon
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className="flex items-center gap-2 text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-slate-900 block px-4 py-3 text-base font-semibold transition-all duration-300 rounded-lg"
                    onClick={() => setIsMenuOpen(false)}
                  >
                    <Icon className="h-5 w-5 text-stone-500 dark:text-stone-400" />
                    {item.name}
                  </Link>
                )
              })}
              
              {/* Séparateur pour mobile */}
              <div className="border-t border-stone-200 dark:border-slate-800 my-3"></div>
              
              {/* Actions mobile */}
              <div className="px-4 flex items-center gap-3">
                <ThemeToggle />
                <Link
                  href="/portail-entreprise"
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-slate-700 rounded-lg hover:bg-stone-50 dark:hover:bg-slate-900"
                  onClick={() => setIsMenuOpen(false)}
                >
                  <UserPlus className="h-4 w-4" />
                  Espace client
                </Link>
                <UnifiedLoginButton variant="default" className="flex-1" />
              </div>
              
              <Link
                href="/contact"
                className="bg-stone-900 hover:bg-black text-white block px-4 py-3 text-base font-semibold rounded-lg mt-3 transition-all duration-300 text-center"
                onClick={() => setIsMenuOpen(false)}
              >
                Demander un devis
              </Link>
            </div>
          </div>
        )}
      </nav>
    </header>
  )
}

export default Header